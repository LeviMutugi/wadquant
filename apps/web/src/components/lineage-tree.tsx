"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";

type Node = {
  id: string;
  expression: string;
  status: string;
  brainAlphaId: string | null;
  children: Node[];
};

function TreeNode({ node, depth = 0 }: { node: Node; depth?: number }) {
  return (
    <div className="font-mono text-xs">
      <div
        className="flex items-start gap-2 border-l border-slate-700 py-1 pl-3"
        style={{ marginLeft: depth * 16 }}
      >
        <Badge variant="muted">{node.status}</Badge>
        <Link
          href={`/dashboard/alphas/${node.id}`}
          className="text-emerald-400 hover:underline"
        >
          {node.expression.slice(0, 100)}
          {node.expression.length > 100 ? "…" : ""}
        </Link>
      </div>
      {node.children.map((c) => (
        <TreeNode key={c.id} node={c} depth={depth + 1} />
      ))}
    </div>
  );
}

export function LineageTree() {
  const [trees, setTrees] = useState<Node[]>([]);
  const [count, setCount] = useState(0);

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/alphas/lineage");
      if (res.ok) {
        const data = await res.json();
        setTrees(data.trees);
        setCount(data.count);
      }
    }
    load();
  }, []);

  return (
    <Panel
      title="Lineage forest"
      description={`${count} alphas · parent → mutation children`}
    >
      <div data-tour="lineage-forest">
        {trees.length === 0 ? (
          <p className="text-sm text-slate-500">No lineage data yet.</p>
        ) : (
          <div className="space-y-4">
            {trees.map((t) => (
              <TreeNode key={t.id} node={t} />
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
