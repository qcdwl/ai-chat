import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@client/src/lib/utils';
import { Button } from '@client/src/components/ui/button';
import { Textarea } from '@client/src/components/ui/textarea';
import type { ChatMessageItem } from '@shared/api.interface';
import { MarkdownContent } from './MarkdownContent';

interface ChatMessageViewProps {
  message: ChatMessageItem;
  isLastAssistant?: boolean;
  streaming?: boolean;
  onRegenerate?: () => void;
  onEdit?: (content: string) => void;
  editable?: boolean;
  busy?: boolean;
}

export const ChatMessageView: React.FC<ChatMessageViewProps> = ({
  message,
  isLastAssistant,
  streaming,
  onRegenerate,
  onEdit,
  editable,
  busy,
}) => {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(message.content);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      toast.success('已复制');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('复制失败，请手动选择文本复制');
    }
  };

  if (message.role === 'user') {
    if (editing) {
      return (
        <div className="flex flex-col gap-2 rounded-2xl border bg-secondary/40 p-3">
          <Textarea
            value={editValue}
            onChange={(event) => setEditValue(event.target.value)}
            className="min-h-[88px] resize-y bg-background"
            aria-label="编辑问题"
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditing(false);
                setEditValue(message.content);
              }}
            >
              取消
            </Button>
            <Button
              size="sm"
              disabled={!editValue.trim() || busy}
              onClick={() => {
                setEditing(false);
                onEdit?.(editValue.trim());
              }}
            >
              保存并重新提问
            </Button>
          </div>
        </div>
      );
    }
    return (
      <div className="group flex flex-col items-end gap-1.5">
        <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-secondary px-4 py-2.5 text-[15px] leading-relaxed text-secondary-foreground">
          {message.content}
        </div>
        <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            onClick={() => void handleCopy()}
            aria-label="复制问题"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          </Button>
          {editable && onEdit ? (
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground"
              onClick={() => {
                setEditValue(message.content);
                setEditing(true);
              }}
              aria-label="编辑问题"
            >
              <Pencil className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const isError = message.status === 'error';
  const showTyping = streaming && !message.content && !isError;

  return (
    <div className="group flex gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Bot className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
          {message.modelName ? <span>{message.modelName}</span> : null}
          {message.status === 'stopped' ? (
            <span className="rounded-full bg-muted px-2 py-0.5">已停止生成</span>
          ) : null}
        </div>

        {showTyping ? (
          <div className="space-y-2 py-1">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-muted" />
          </div>
        ) : null}

        {message.content ? (
          <MarkdownContent content={message.content} />
        ) : null}

        {isError ? (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="break-words">{message.errorMessage || '生成失败，请稍后重试'}</p>
              {isLastAssistant && onRegenerate ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 h-7 gap-1.5"
                  disabled={busy}
                  onClick={onRegenerate}
                >
                  <RefreshCw className="size-3.5" />
                  重新生成
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {!streaming && message.content ? (
          <div className="mt-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground"
              onClick={() => void handleCopy()}
              aria-label="复制回答"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </Button>
            {isLastAssistant && onRegenerate ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                disabled={busy}
                onClick={onRegenerate}
                aria-label="重新生成回答"
              >
                <RefreshCw className="size-3.5" />
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
