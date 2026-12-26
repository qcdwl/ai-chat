import React, { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github.css';

import { cn } from '@client/src/lib/utils';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface MarkdownContentProps {
  content: string;
  className?: string;
}

const CodeBlock: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async (): Promise<void> => {
    const codeElement = containerRef.current?.querySelector('code');
    const text = codeElement?.textContent ?? containerRef.current?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('代码已复制');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('复制失败，请手动选择代码复制');
    }
  };

  return (
    <div ref={containerRef} className="group relative my-3">
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-md border bg-background/90 px-2 py-1 text-xs text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
        aria-label="复制代码"
      >
        {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
        {copied ? '已复制' : '复制'}
      </button>
      <pre>{children}</pre>
    </div>
  );
};

export const MarkdownContent: React.FC<MarkdownContentProps> = ({ content, className }) => {
  return (
    <div className={cn('aiqa-markdown prose prose-sm max-w-none break-words dark:prose-invert', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { ignoreMissing: true }]]}
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          code: ({ className: codeClassName, children, ...props }) => {
            const isBlock = typeof codeClassName === 'string' && codeClassName.includes('language-');
            if (isBlock) {
              return (
                <code className={codeClassName} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code className="rounded bg-muted px-1.5 py-0.5 text-[0.85em]" {...props}>
                {children}
              </code>
            );
          },
          a: ({ children, href }) => (
            <UniversalLink
              to={href ?? ''}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-2 hover:underline"
            >
              {children}
            </UniversalLink>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
