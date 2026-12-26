import React, { useEffect, useRef } from 'react';
import { ArrowUp, Square } from 'lucide-react';

import { cn } from '@client/src/lib/utils';
import { Button } from '@client/src/components/ui/button';
import { Textarea } from '@client/src/components/ui/textarea';

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  generating?: boolean;
  disabled?: boolean;
  placeholder?: string;
  modelSelector?: React.ReactNode;
  className?: string;
  autoFocus?: boolean;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  value,
  onChange,
  onSubmit,
  onStop,
  generating = false,
  disabled = false,
  placeholder = '输入你的问题，按 Enter 发送，Shift + Enter 换行',
  modelSelector,
  className,
  autoFocus,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 200)}px`;
  }, [value]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!generating && !disabled && value.trim()) onSubmit();
    }
  };

  const canSend = value.trim().length > 0 && !disabled;

  return (
    <div
      className={cn(
        'rounded-2xl border bg-background p-2.5 shadow-sm transition-shadow focus-within:border-primary/50 focus-within:shadow-md',
        className,
      )}
    >
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={1}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-label="输入问题"
        className="max-h-[200px] min-h-[44px] resize-none border-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed shadow-none focus-visible:ring-0"
      />
      <div className="mt-1 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {modelSelector}
        </div>
        {generating ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0 gap-1.5 rounded-full"
            onClick={onStop}
            aria-label="停止生成"
          >
            <Square className="size-3.5 fill-current" />
            停止
          </Button>
        ) : (
          <Button
            type="button"
            size="icon"
            className="size-8 shrink-0 rounded-full"
            disabled={!canSend}
            onClick={onSubmit}
            aria-label="发送"
          >
            <ArrowUp className="size-4" />
          </Button>
        )}
      </div>
    </div>
  );
};
