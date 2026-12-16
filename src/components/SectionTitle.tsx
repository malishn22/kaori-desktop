import { Underline } from './Underline';

export function SectionTitle({ children }: { children: string }) {
  return (
    <div className="px-6 pb-2 pt-4">
      <p className="text-sm font-kalam font-bold text-ink2">{children}</p>
      <Underline width={26} className="mt-0.5 text-amber" />
    </div>
  );
}
