import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils.js';

const Sheet = Dialog.Root;
const SheetTitle = Dialog.Title;
const SheetDescription = Dialog.Description;

const SheetContent = React.forwardRef(({ className, children, ...props }, ref) => (
  <Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/35" />
    <Dialog.Content ref={ref} className={cn('fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-[2rem] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-7', className)} {...props}>
      {children}
      <Dialog.Close className="absolute right-5 top-5 grid h-11 w-11 place-items-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" aria-label="Close">
        <X className="h-5 w-5" aria-hidden="true" />
      </Dialog.Close>
    </Dialog.Content>
  </Dialog.Portal>
));
SheetContent.displayName = 'SheetContent';

export { Sheet, SheetContent, SheetTitle, SheetDescription };
