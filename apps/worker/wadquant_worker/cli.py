"""CLI entrypoint for wadquant-worker."""

from __future__ import annotations

import argparse
import json
import logging
import sys
from typing import Any

from wadquant_worker.config import WorkerConfig
from wadquant_worker.worker import WorkerLoop


def _setup_logging(level: str) -> None:
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        datefmt="%H:%M:%S",
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="wadquant-worker", description="Wadquant BRAIN pipeline worker")
    parser.add_argument("--env", help="Path to .env file")
    sub = parser.add_subparsers(dest="cmd")

    run_p = sub.add_parser("run", help="Always-on lease loop")
    run_p.add_argument("--once", action="store_true", help="Process at most one job then exit")
    run_p.add_argument("--standalone", action="store_true", help="Force WORKER_STANDALONE=1")

    enq = sub.add_parser("enqueue", help="Enqueue a job (standalone only)")
    enq.add_argument("type", choices=["pipeline_run", "simulate_batch", "refine", "submit", "kb_ingest"])
    enq.add_argument("--payload", default="{}", help="JSON payload")
    enq.add_argument("--file", help="JSON payload file")

    pipe = sub.add_parser("pipeline", help="Run one pipeline_run immediately (no queue)")
    pipe.add_argument("--batch-size", type=int, default=None)
    pipe.add_argument("--review", action="store_true")
    pipe.add_argument("--no-submit", action="store_true")
    pipe.add_argument("--no-refine", action="store_true")
    pipe.add_argument(
        "--generation-mode",
        choices=["COMBINATORIAL", "LLM", "HYBRID"],
        default=None,
        help="Force a generation mode. COMBINATORIAL=templates only (no LLM calls). "
        "LLM=LLM proposals only, no template fallback. HYBRID=both, LLM always invoked.",
    )
    pipe.add_argument(
        "--llm-failure-policy",
        choices=["pause", "fail", "fallback_combinatorial"],
        default=None,
        help="What to do if LLM mode is selected and every LLM call fails this run.",
    )
    pipe.add_argument("--payload", default="{}")

    auth = sub.add_parser("auth", help="Test BRAIN authentication")
    auth.add_argument("--resume-persona", action="store_true")

    sim = sub.add_parser("simulate", help="Simulate expressions immediately")
    sim.add_argument("expressions", nargs="+", help="FASTEXPR strings")
    sim.add_argument("--decay", type=int, default=0)
    sim.add_argument("--region", default="USA")

    list_p = sub.add_parser("jobs", help="List standalone jobs")
    list_p.add_argument("--limit", type=int, default=20)

    args = parser.parse_args(argv)
    config = WorkerConfig.from_env(args.env)
    if getattr(args, "standalone", False):
        config.standalone = True
    _setup_logging(config.log_level)

    if args.cmd is None or args.cmd == "run":
        # default to run
        if args.cmd is None:
            # re-parse as run for `python -m wadquant_worker`
            loop = WorkerLoop(config)
            if config.standalone and not loop.store.list_jobs(1):  # type: ignore
                logging.getLogger(__name__).info("No jobs queued — enqueue with: python -m wadquant_worker enqueue pipeline_run")
            loop.run_forever()
            return 0
        if args.standalone:
            config.standalone = True
        loop = WorkerLoop(config)
        if args.once:
            job = loop.lease()
            if not job:
                print("No job available")
                return 0
            try:
                result = loop.process_one(job)
                loop.report_complete(str(job["id"]), result)
                print(json.dumps(_result_dict(result), indent=2))
            except Exception as e:
                loop.report_fail(str(job["id"]), str(e))
                raise
            return 0
        loop.run_forever()
        return 0

    if args.cmd == "enqueue":
        config.standalone = True
        loop = WorkerLoop(config)
        payload = _load_payload(args)
        job_id = loop.enqueue_standalone(args.type, payload)
        print(job_id)
        return 0

    if args.cmd == "pipeline":
        config.standalone = True
        # Force mock if no creds and not already mock
        if not config.brain_email and not config.brain_mock:
            logging.getLogger(__name__).warning("No BRAIN_EMAIL — enabling BRAIN_MOCK=1")
            config.brain_mock = True
        if config.brain_mock and not config.brain_email:
            config.brain_email = "mock@local"
            config.brain_password = "mock"
        loop = WorkerLoop(config)
        payload = json.loads(args.payload)
        if args.batch_size:
            payload["batch_size"] = args.batch_size
        if args.review:
            payload["review_mode"] = True
            payload["autonomy"] = "review"
        if args.no_submit:
            payload["submit"] = False
        if args.no_refine:
            payload["refine"] = False
        if args.generation_mode:
            payload["generation_methods"] = (
                ["TEMPLATE"] if args.generation_mode == "COMBINATORIAL"
                else ["LLM"] if args.generation_mode == "LLM"
                else ["TEMPLATE", "LLM"]
            )
        if args.llm_failure_policy:
            payload["llm_failure_policy"] = args.llm_failure_policy
        job = {"id": "cli_pipeline", "type": "pipeline_run", "payload": payload}
        result = loop.process_one(job)
        print(json.dumps(_result_dict(result), indent=2))
        return 0

    if args.cmd == "auth":
        from wadquant_brain.client import BrainClient

        client = BrainClient(
            base_url=config.brain_api_url,
            email=config.brain_email,
            password=config.brain_password,
            mock=config.brain_mock,
        )
        if args.resume_persona:
            result = client.resume_persona()
        else:
            result = client.start_session()
        print(json.dumps({
            "ok": result.ok,
            "persona_required": result.persona_required,
            "persona_url": result.persona_url,
            "message": result.message,
        }, indent=2))
        return 0 if result.ok else 1

    if args.cmd == "simulate":
        config.standalone = True
        if not config.brain_email and not config.brain_mock:
            config.brain_mock = True
        if config.brain_mock and not config.brain_email:
            config.brain_email = "mock@local"
            config.brain_password = "mock"
        loop = WorkerLoop(config)
        job = {
            "id": "cli_sim",
            "type": "simulate_batch",
            "payload": {
                "expressions": args.expressions,
                "settings": {"decay": args.decay, "region": args.region},
            },
        }
        result = loop.process_one(job)
        print(json.dumps(_result_dict(result), indent=2))
        return 0

    if args.cmd == "jobs":
        config.standalone = True
        loop = WorkerLoop(config)
        assert loop.store
        for j in loop.store.list_jobs(args.limit):
            print(f"{j['id']}\t{j['status']}\t{j['type']}")
        return 0

    parser.print_help()
    return 1


def _load_payload(args: argparse.Namespace) -> dict[str, Any]:
    if args.file:
        with open(args.file, encoding="utf-8") as f:
            return json.load(f)
    return json.loads(args.payload)


def _result_dict(result: Any) -> dict[str, Any]:
    return {
        "job_id": result.job_id,
        "job_type": result.job_type,
        "candidates_generated": result.candidates_generated,
        "simulated": result.simulated,
        "passed": result.passed,
        "submitted": result.submitted,
        "refined": result.refined,
        "abandoned": result.abandoned,
        "losers_marked": result.losers_marked,
        "quota_paused": result.quota_paused,
        "llm_paused": getattr(result, "llm_paused", False),
        "generation": getattr(result, "generation", {}),
        "alphas": result.alphas,
        "review_queue": result.review_queue,
        "errors": result.errors,
    }


if __name__ == "__main__":
    sys.exit(main())
