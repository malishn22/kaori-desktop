import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useDismiss } from '../hooks/useDismiss';
import { MenuItems, type MenuItem } from './MenuItems';

type OpenMenu = (e: { clientX: number; clientY: number; preventDefault: () => void }, items: MenuItem[]) => void;
type Menu = { id: number; x: number; y: number; items: MenuItem[] };

const MARGIN = 8; // px kept free between the menu and the window's edge

const ContextMenuContext = createContext<OpenMenu>(() => {});

/** Call the result from `onContextMenu` to show a menu at the pointer. */
export const useContextMenu = () => useContext(ContextMenuContext);

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const open = useCallback<OpenMenu>((e, items) => {
    e.preventDefault();
    const { clientX: x, clientY: y } = e;
    setMenu((previous) => ({ id: (previous?.id ?? 0) + 1, x, y, items }));
  }, []);

  return (
    <ContextMenuContext.Provider value={open}>
      {children}
      {menu && <ContextMenu key={menu.id} {...menu} close={() => setMenu(null)} />}
    </ContextMenuContext.Provider>
  );
}

function ContextMenu({ x, y, items, close }: Menu & { close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  useDismiss(true, ref, close);

  // Moved back inside the window, also when a row expands and the menu grows.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () =>
      setPosition({
        left: Math.max(MARGIN, Math.min(x, window.innerWidth - el.offsetWidth - MARGIN)),
        top: Math.max(MARGIN, Math.min(y, window.innerHeight - el.offsetHeight - MARGIN)),
      });
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [x, y]);

  return (
    <div
      ref={ref}
      style={position}
      className="fixed z-30 max-h-[calc(100vh-16px)] w-60 overflow-y-auto rounded-2xl border border-line2 bg-paper shadow-popup"
    >
      <MenuItems items={items} close={close} />
    </div>
  );
}
