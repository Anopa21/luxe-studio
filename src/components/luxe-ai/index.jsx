import { lazy, Suspense, useRef, useState } from "react";

// The chat panel is only downloaded the first time someone opens it,
// so it adds nothing to the page's first load.
const loadPanel = () => import("./Panel");
const Panel = lazy(loadPanel);

export default function LuxeAI() {
    const [open, setOpen] = useState(false);
    const [everOpened, setEverOpened] = useState(false);
    const buttonRef = useRef(null);

    function toggle() {
        setEverOpened(true);
        setOpen((o) => !o);
    }

    function close() {
        setOpen(false);
        buttonRef.current?.focus();
    }

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                onPointerEnter={loadPanel}
                onFocus={loadPanel}
                aria-expanded={open}
                aria-controls="luxe-ai-panel"
                style={{ bottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}
                className={`fixed right-5 z-40 items-center gap-3 rounded-full border border-gold bg-ink/90 px-5 py-3 text-[0.7rem] uppercase tracking-[0.28em] text-gold backdrop-blur transition-colors duration-500 hover:bg-gold hover:text-ink sm:right-6 ${open ? "hidden sm:inline-flex" : "inline-flex"
                    }`}
            >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8L18 16z" />
                </svg>
                {open ? "Close" : "Ask Luxe AI"}
            </button>

            {everOpened && (
                <Suspense fallback={null}>
                    <Panel open={open} onClose={close} />
                </Suspense>
            )}
        </>
    );
}