"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import Editor from "react-simple-code-editor";
import Prism from "prismjs";
import "prismjs/components/prism-python";
import "prismjs/themes/prism-tomorrow.css"; // A dark theme
import {
  Play,
  Save,
  Plus,
  FileCode,
  BookOpen,
  Terminal,
  Image as ImageIcon,
  Copy,
  Check,
  AlertTriangle,
  Loader2
} from "lucide-react";

interface ResearchFile {
  filename: string;
  path: string;
  sizeBytes: number;
  updatedAt: string;
}

interface NotebookCell {
  cell_type: "code" | "markdown";
  source: string[];
  outputs?: Array<{
    output_type: string;
    text?: string[];
    data?: {
      "image/png"?: string;
      "text/plain"?: string[];
    };
  }>;
}

export function ResearchSandbox() {
  const [files, setFiles] = useState<ResearchFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [ipynbCells, setIpynbCells] = useState<NotebookCell[]>([]);
  const [activeNotebookCellIndex, setActiveNotebookCellIndex] = useState<number | null>(null);

  // New file input state
  const [newFilename, setNewFilename] = useState("");
  const [isCreatingFile, setIsCreatingFile] = useState(false);

  // Scratchpad active code
  const [sandboxCode, setSandboxCode] = useState<string>(
    `# Wadquant Quantitative Research Cell\n# You can import ace_lib.py to fetch data and simulate alphas\n\nimport ace_lib\nimport pandas as pd\nimport matplotlib.pyplot as plt\n\nprint("Loading alpha creation engine...")\n# Test a simple operator\nprint("ACE API loaded successfully!")\n`
  );

  // Results
  const [stdout, setStdout] = useState("");
  const [stderr, setStderr] = useState("");
  const [plots, setPlots] = useState<string[]>([]);

  // UI state
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [runningCode, setRunningCode] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Load list of files
  const loadFileList = async () => {
    setLoadingFiles(true);
    try {
      const res = await fetch("/api/research/files");
      const data = await res.json();
      if (data.files) {
        setFiles(data.files);
        // Auto select first file if none is selected
        if (!selectedFile && data.files.length > 0) {
          selectFile(data.files[0].path);
        }
      }
    } catch (err) {
      console.error("Failed to load research files", err);
    } finally {
      setLoadingFiles(false);
    }
  };

  // Select a file and read it
  const selectFile = async (filePath: string) => {
    setSelectedFile(filePath);
    try {
      const res = await fetch(`/api/research/files?path=${encodeURIComponent(filePath)}`);
      const data = await res.json();
      if (data.content) {
        setFileContent(data.content);
        if (filePath.endsWith(".ipynb")) {
          try {
            const parsed = JSON.parse(data.content);
            setIpynbCells(parsed.cells || []);
            setActiveNotebookCellIndex(null);
          } catch (e) {
            console.error("Failed to parse notebook JSON", e);
            setIpynbCells([]);
          }
        } else {
          setSandboxCode(data.content);
          setIpynbCells([]);
        }
      }
    } catch (err) {
      console.error("Failed to read research file", err);
    }
  };

  // Save current scratchpad code back to file
  const saveFile = async () => {
    if (!selectedFile) return;
    setSavingFile(true);
    try {
      const res = await fetch("/api/research/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: selectedFile,
          content: selectedFile.endsWith(".ipynb") ? fileContent : sandboxCode,
        }),
      });
      if (res.ok) {
        loadFileList();
      }
    } catch (err) {
      console.error("Failed to save research file", err);
    } finally {
      setSavingFile(false);
    }
  };

  // Create new Python file
  const createNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFilename) return;
    const finalName = newFilename.endsWith(".py") ? newFilename : `${newFilename}.py`;
    try {
      const res = await fetch("/api/research/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: finalName,
          content: `# Research scratchpad: ${finalName}\n# Write your code here...\n`,
        }),
      });
      if (res.ok) {
        setNewFilename("");
        setIsCreatingFile(false);
        await loadFileList();
        selectFile(finalName);
      }
    } catch (err) {
      console.error("Failed to create file", err);
    }
  };

  // Run the code in Python sandbox
  const runCode = async (codeToRun?: string) => {
    const code = codeToRun || sandboxCode;
    setRunningCode(true);
    setStdout("");
    setStderr("");
    setPlots([]);
    try {
      const res = await fetch("/api/research/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      setStdout(data.stdout || "");
      setStderr(data.stderr || "");
      setPlots(data.plots || []);
    } catch (err) {
      setStderr(err instanceof Error ? err.message : "Network error calling sandbox.");
    } finally {
      setRunningCode(false);
    }
  };

  // Load files on mount
  useEffect(() => {
    loadFileList();
  }, []);

  const copyToClipboard = (text: string, index: number | null) => {
    navigator.clipboard.writeText(text);
    if (index !== null) {
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 2000);
    } else {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
      {/* File browser */}
      <div className="flex flex-col rounded-md border border-slate-800 bg-slate-900/40 p-4 lg:col-span-1">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
            Research Files
          </h2>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setIsCreatingFile(!isCreatingFile)}
            className="h-6 px-1.5 text-slate-400 hover:text-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>

        {isCreatingFile && (
          <form onSubmit={createNewFile} className="mt-3 space-y-2">
            <Input
              value={newFilename}
              onChange={(e) => setNewFilename(e.target.value)}
              placeholder="my_alpha_test.py"
              className="h-8 text-xs"
            />
            <div className="flex justify-end gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsCreatingFile(false)}
                className="h-7 text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700">
                Create
              </Button>
            </div>
          </form>
        )}

        <div className="mt-3 flex-1 space-y-1 overflow-y-auto max-h-[300px] lg:max-h-none">
          {loadingFiles ? (
            <div className="flex justify-center py-6 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : files.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500">
              No python scripts or notebooks found in workspace root.
            </div>
          ) : (
            files.map((file) => {
              const isSelected = selectedFile === file.path;
              const isNotebook = file.filename.endsWith(".ipynb");
              return (
                <button
                  key={file.path}
                  onClick={() => selectFile(file.path)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? "bg-slate-800 text-emerald-400"
                      : "text-slate-400 hover:bg-slate-900/60 hover:text-slate-200"
                  }`}
                >
                  {isNotebook ? (
                    <BookOpen className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                  ) : (
                    <FileCode className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  )}
                  <span className="truncate flex-1 font-mono">{file.filename}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800 text-[10px] text-slate-500">
          Tip: Run <code className="bg-slate-900 px-1 py-0.5 rounded text-slate-400">make notebook</code> in your console to launch standard Jupyter.
        </div>
      </div>

      {/* Editor & Execution sandbox */}
      <div className="flex flex-col space-y-4 lg:col-span-3">
        {/* Editor Card */}
        <div className="rounded-md border border-slate-800 bg-slate-950 p-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-emerald-400" />
              <span className="font-mono text-sm font-semibold text-slate-200">
                {selectedFile ? selectedFile : "Research Scratchpad"}
              </span>
              {selectedFile?.endsWith(".ipynb") && (
                <Badge variant="muted" className="bg-blue-900/40 text-blue-300 border-blue-800/80">
                  Jupyter Notebook
                </Badge>
              )}
            </div>

            <div className="flex gap-2">
              {selectedFile && !selectedFile.endsWith(".ipynb") && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={saveFile}
                  disabled={savingFile}
                  className="h-8 gap-1.5 text-xs text-slate-300 border-slate-800 hover:bg-slate-900"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingFile ? "Saving..." : "Save"}
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => runCode()}
                disabled={runningCode}
                className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700"
              >
                {runningCode ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                {runningCode ? "Executing..." : "Run Scratchpad"}
              </Button>
            </div>
          </div>

          <div className="mt-3">
            {selectedFile?.endsWith(".ipynb") ? (
              // Jupyter notebook cell viewer
              <div className="space-y-4 max-h-[450px] overflow-y-auto pr-1">
                {ipynbCells.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-500">
                    Empty notebook cells.
                  </div>
                ) : (
                  ipynbCells.map((cell, idx) => {
                    const isCode = cell.cell_type === "code";
                    const sourceText = cell.source.join("");
                    return (
                      <div
                        key={idx}
                        onClick={() => setActiveNotebookCellIndex(idx)}
                        className={`rounded border p-3 transition-colors ${
                          isCode
                            ? "bg-slate-900/30 border-slate-800"
                            : "bg-slate-900/10 border-transparent hover:border-slate-800/30"
                        } ${activeNotebookCellIndex === idx ? "border-emerald-700 ring-1 ring-emerald-900" : ""}`}
                      >
                        <div className="flex justify-between items-center mb-1 text-[10px] text-slate-500 font-mono">
                          <span>
                            [{idx}] {isCode ? "Code Cell" : "Markdown Cell"}
                          </span>
                          <div className="flex gap-2 opacity-60 hover:opacity-100">
                            {isCode && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  runCode(sourceText);
                                }}
                                className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                Run Cell
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                copyToClipboard(sourceText, idx);
                              }}
                              className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                            >
                              {copiedIndex === idx ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {isCode ? (
                          <pre className="font-mono text-xs text-slate-300 overflow-x-auto whitespace-pre-wrap bg-slate-950 p-2.5 rounded border border-slate-900">
                            <code>{sourceText || "# Empty"}</code>
                          </pre>
                        ) : (
                          <div className="text-xs text-slate-300 leading-relaxed font-sans select-text whitespace-pre-wrap">
                            {sourceText || "*Empty text*"}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              // Raw python editor
              <div className="relative">
                <div className="h-[300px] overflow-auto rounded-md border border-slate-800 bg-slate-950 text-slate-200">
                  <Editor
                    value={sandboxCode}
                    onValueChange={(code) => setSandboxCode(code)}
                    highlight={(code) => Prism.highlight(code, Prism.languages.python, "python")}
                    padding={16}
                    className="font-mono text-xs focus-visible:outline-none min-h-full"
                    textareaClassName="focus-visible:outline-none"
                    style={{
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                    }}
                  />
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => copyToClipboard(sandboxCode, null)}
                  className="absolute right-2 top-2 h-7 px-2 text-slate-500 hover:text-slate-300 bg-slate-950/80 hover:bg-slate-900 border border-slate-900"
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Console / Output Panel */}
        <div className="rounded-md border border-slate-800 bg-slate-950 p-4">
          <div className="flex items-center gap-2 pb-2.5 border-b border-slate-800 text-slate-300">
            <Terminal className="h-4 w-4 text-slate-400" />
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider">
              Execution Result
            </h3>
          </div>

          <div className="mt-3 space-y-3 font-mono text-xs">
            {/* Loading spinner */}
            {runningCode && (
              <div className="flex items-center gap-2 text-slate-400 py-2">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                <span>Running code in Python sandbox...</span>
              </div>
            )}

            {/* No outputs yet */}
            {!runningCode && !stdout && !stderr && plots.length === 0 && (
              <div className="text-slate-600 italic py-2">
                Outputs and generated plots will be rendered here.
              </div>
            )}

            {/* Standard error */}
            {stderr && (
              <div className="rounded border border-red-950 bg-red-950/10 p-3 text-red-400">
                <div className="flex items-center gap-1.5 mb-1 font-bold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Traceback / Errors:
                </div>
                <pre className="whitespace-pre-wrap leading-relaxed">{stderr}</pre>
              </div>
            )}

            {/* Standard output */}
            {stdout && (
              <div className="rounded border border-slate-900 bg-slate-900/20 p-3 text-slate-200">
                <div className="text-slate-500 font-bold mb-1 border-b border-slate-900 pb-1">
                  Console Output:
                </div>
                <pre className="whitespace-pre-wrap leading-relaxed">{stdout}</pre>
              </div>
            )}

            {/* Generated plots */}
            {plots.length > 0 && (
              <div className="space-y-4">
                <div className="text-slate-400 font-bold flex items-center gap-1.5 border-b border-slate-900 pb-1">
                  <ImageIcon className="h-4 w-4 text-blue-400" />
                  Generated Research Visualizations:
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {plots.map((plot, idx) => (
                    <div key={idx} className="rounded border border-slate-800 bg-slate-900/30 p-2 overflow-hidden flex flex-col items-center">
                      <img
                        src={`data:image/png;base64,${plot}`}
                        alt={`Research Plot ${idx}`}
                        className="max-w-full h-auto rounded border border-slate-950"
                      />
                      <span className="text-[10px] text-slate-500 mt-2 font-mono">
                        Figure {idx + 1} (Matplotlib Agg PNG)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
