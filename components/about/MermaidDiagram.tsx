"use client";

import { useEffect, useRef, useState } from "react";

interface MermaidDiagramProps {
  source: string;
  id: string;
  /** Short text alternative for screen readers; the diagram source is also shown on request. */
  title: string;
}

/**
 * Renders a Mermaid diagram in the browser. Mermaid is an npm
 * dependency loaded with a dynamic import, so it ships as its own chunk
 * on the about pages only and nothing is fetched from a CDN at runtime.
 * securityLevel "strict" makes Mermaid sanitize the SVG it returns and
 * disables click handlers and HTML labels in diagram source.
 */
export function MermaidDiagram({ source, id, title }: MermaidDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const renderDiagram = async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "strict" });
        const { svg } = await mermaid.render(id, source);
        if (!cancelled && containerRef.current) {
          containerRef.current.innerHTML = svg;
        }
      } catch (err) {
        if (!cancelled) setError(String(err));
      }
    };

    renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [source, id]);

  return (
    <figure className="rounded-lg border border-border bg-card p-6 overflow-x-auto space-y-3">
      <div ref={containerRef} className="text-sm" role="img" aria-label={title} />
      {error && <p className="text-xs text-red-600">Failed to render diagram: {error}</p>}
      <figcaption className="text-xs text-muted-foreground">
        <details>
          <summary className="cursor-pointer">{title} (diagram source)</summary>
          <pre className="mt-2 whitespace-pre-wrap">{source}</pre>
        </details>
      </figcaption>
    </figure>
  );
}
