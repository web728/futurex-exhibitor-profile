
"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

interface DialogContentProps {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function DialogContent({
  title,
  description,
  children,
  className,
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      {/* Backdrop */}
      <DialogPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-50 bg-ink/60",
          "data-[state=open]:animate-soft-fade",
        )}
      />

      {/* Dialog panel */}
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50",
          "w-[calc(100%-2rem)] max-w-[560px]",
          "max-h-[calc(100dvh-2rem)]",
          "-translate-x-1/2 -translate-y-1/2",
          "overflow-y-auto overscroll-contain",
          "rounded-[3px] border-t-4 border-hazard",
          "bg-white shadow-xl",
          "p-4 sm:p-6",
          "scrollbar-subtle",
          "data-[state=open]:animate-soft-fade",
          className,
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title
              className={cn(
                "break-words text-lg font-bold",
                "leading-snug tracking-[-0.025em]",
                "text-ink sm:text-xl",
              )}
            >
              {title}
            </DialogPrimitive.Title>

            {description ? (
              <DialogPrimitive.Description
                className="mt-1.5 text-sm leading-relaxed text-steel"
              >
                {description}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">
                {title}
              </DialogPrimitive.Description>
            )}
          </div>

          <DialogPrimitive.Close
            className={cn(
              "-mr-1 -mt-1",
              "inline-flex size-10 shrink-0",
              "items-center justify-center",
              "rounded-[3px] text-steel",
              "transition-soft",
              "hover:bg-mist hover:text-ink",
              "active:bg-line",
            )}
            aria-label="Close dialog"
          >
            <X className="size-5" aria-hidden="true" />
          </DialogPrimitive.Close>
        </div>

        {/* Content */}
        <div className="mt-5 min-w-0 sm:mt-6">
          {children}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
