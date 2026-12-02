import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ToolbarContribution } from "../../../../../core/contributions/types";
import type { AppRuntime } from "../../../../../core/types/module";
import logo from "../../../../../../icon2-backgroundless.png";
import { ToolbarMenuItem } from "./ToolbarMenuItem";

interface ToolbarMenuProps {
  runtime: AppRuntime;
  menus: ToolbarContribution[];
  trailing?: ReactNode;
}

export function ToolbarMenu({ runtime, menus, trailing }: ToolbarMenuProps): JSX.Element {
  const center = menus.filter((menu) => menu.renderCenter);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current) return;
      if (event.target instanceof Node && rootRef.current.contains(event.target)) return;
      setOpenMenuId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || !openMenuId) return;
      setOpenMenuId(null);
      event.preventDefault();
      event.stopPropagation();
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenuId]);

  return (
    <header ref={rootRef} className={center.length ? "top-toolbar toolbar toolbar-has-center" : "top-toolbar toolbar"}>
      <div className="toolbar-left">
        <div className="toolbar-brand">
          <img src={logo} alt={runtime.env.appName} className="app-logo toolbar-logo" />
          <div className="toolbar-brand-copy toolbar-brand-text">
            <strong className="toolbar-brand-name">{runtime.env.appName}</strong>
            <span className="toolbar-brand-sub">robotics control surface</span>
          </div>
        </div>
        <nav className="toolbar-menus">
          {menus.filter((menu) => !menu.renderCenter).map((menu) => (
            <div key={menu.id} className={`toolbar-menu dd-wrap ${openMenuId === menu.id ? "open" : ""}`}>
              <button
                type="button"
                className="toolbar-menu-trigger toolbar-btn"
                onClick={() => {
                  if (menu.commandId) {
                    setOpenMenuId(null);
                    void runtime.commands.execute(menu.commandId);
                    return;
                  }
                  setOpenMenuId((current) => (current === menu.id ? null : menu.id));
                }}
              >
                {menu.label}
              </button>
              {openMenuId === menu.id && (menu.items?.length ?? 0) > 0 ? (
                <div className="toolbar-dropdown dd-menu">
                  {(menu.items ?? []).map((item) => (
                    <ToolbarMenuItem
                      key={item.id}
                      item={item}
                      onExecute={(commandId) => {
                        void runtime.commands.execute(commandId);
                      }}
                      onClose={() => setOpenMenuId(null)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </nav>
      </div>
      {center.length > 0 && (
        <div className="toolbar-center">
          {center.map((item) => <div key={item.id}>{item.renderCenter?.()}</div>)}
        </div>
      )}
      {trailing && <div className="toolbar-right">{trailing}</div>}
    </header>
  );
}
