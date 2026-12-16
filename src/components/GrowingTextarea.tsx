import type { Ref, TextareaHTMLAttributes } from 'react';

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; ref?: Ref<HTMLTextAreaElement> };

const TEXT = 'col-start-1 row-start-1 min-w-0 whitespace-pre-wrap break-words text-[15px] leading-[22px]';

// A textarea as high as its text. An invisible copy of the text in the same grid cell sets the height.
export function GrowingTextarea({ value, className = '', ...props }: Props) {
  return (
    <div className={`grid ${className}`}>
      <div aria-hidden className={`invisible ${TEXT}`}>
        {value || props.placeholder}{' '}
      </div>
      <textarea
        rows={1}
        value={value}
        {...props}
        className={`h-full w-full resize-none overflow-hidden bg-transparent text-ink outline-none placeholder:text-ink4 ${TEXT}`}
      />
    </div>
  );
}
