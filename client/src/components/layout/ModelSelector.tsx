import React from 'react';
import { Sparkles } from 'lucide-react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@client/src/lib/utils';
import type { PublicModel } from '@shared/api.interface';

interface ModelSelectorProps {
  models: PublicModel[];
  value: string;
  onChange: (value: string) => void;
  loading?: boolean;
  className?: string;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  models,
  value,
  onChange,
  loading,
  className,
}) => {
  if (loading) {
    return <Skeleton className={cn('h-9 w-40 rounded-lg', className)} />;
  }
  if (models.length === 0) {
    return (
      <span className={cn('text-sm text-muted-foreground', className)}>暂无可用模型</span>
    );
  }
  const selectedModel = models.find((model) => model.id === value);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        className={cn('h-9 w-[210px] border-none bg-transparent px-2 shadow-none hover:bg-muted/60', className)}
        aria-label="选择模型"
      >
        <Sparkles className="size-4 shrink-0 text-primary" />
        <SelectValue placeholder="选择模型">
          {selectedModel?.displayName ?? ''}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {models.map((model) => (
          <SelectItem key={model.id} value={model.id} textValue={model.displayName}>
            <span className="flex flex-col">
              <span className="text-sm font-medium">{model.displayName}</span>
              {model.description ? (
                <span className="max-w-[240px] truncate text-xs text-muted-foreground">
                  {model.description}
                </span>
              ) : null}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
