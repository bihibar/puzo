import { Bar, Button, Pin, Stage, Text, Window, box, inset, type Act } from "./stage";
import "./how.css";

// The empty Changes tab shows the loop it's for, on a captured screen: click an element, write the
// note, the pin lands, the note joins Changes, one prompt is copied.

type S = {
  hover: boolean;
  popup: boolean;
  typed: string;
  pin: boolean;
  changes: boolean;
  copied: boolean;
};

const NOTE = "Show change vs last month";
const initial: S = { hover: false, popup: false, typed: "", pin: false, changes: false, copied: false };
const POSTER: S = { ...initial, pin: true, changes: true, copied: true };

async function script(a: Act<S>) {
  await a.wait(700);
  // 1. point at the element and click it
  await a.move("revenue");
  await a.set({ hover: true });
  await a.wait(350);
  await a.click();
  await a.set({ popup: true });
  await a.wait(300);
  // 2. the note
  await a.type("typed", NOTE);
  await a.wait(250);
  await a.click("add");
  // 3. the pin lands and the note joins Changes
  await a.set({ popup: false, hover: false, pin: true });
  await a.wait(450);
  await a.set({ changes: true });
  await a.wait(700);
  // 4. one prompt for the agent
  await a.move("copy");
  await a.wait(250);
  await a.click();
  await a.set({ copied: true });
  await a.move("rest");
  await a.wait(2200);
  // reset: the card goes back down, the pin lifts off, the copy resets with it
  await a.set({ changes: false });
  await a.wait(250);
  await a.set({ pin: false, copied: false });
  await a.set({ typed: "" });
  await a.wait(500);
}

export function HowItWorks() {
  return (
    <Stage width={352} height={292} initial={initial} poster={POSTER} script={script} accent="#ec003f"
      cursor={{ at: "rest", ripple: true }} className="how" fidelity="standard">
      {(s, rect) => (
        <>
          <Window url="ledgerly.app" className="how-window" data-cursor={s.popup ? undefined : "crosshair"}>
            <div className="how-app">
              <aside className="how-side">
                <Bar w={16} h={16} r={5} tone={4} />
                <Bar w={34} h={6} tone={3} />
                <Bar w={28} h={6} tone={2} />
                <Bar w={32} h={6} tone={2} />
              </aside>
              <main className="how-main">
                <Bar w={96} h={8} tone={4} />
                <div className="how-cards">
                  <div className="how-card" data-target="revenue">
                    <Text className="how-k">Revenue</Text>
                    <Text className="how-v">$48,210</Text>
                  </div>
                  <div className="how-card"><Bar w={40} h={5} tone={3} /><Bar w={52} h={12} r={3} tone={4} /></div>
                  <div className="how-card"><Bar w={34} h={5} tone={3} /><Bar w={30} h={12} r={3} tone={4} /></div>
                </div>
                <div className="how-table">
                  {[64, 48, 56, 40, 52, 44].map((w, i) => (
                    <div key={i} className="how-row"><Bar w={w} h={6} tone={2} /><Bar w={38} h={6} tone={2} /><Bar w={30} h={12} r={6} tone={1} /></div>
                  ))}
                </div>
              </main>
            </div>
          </Window>

          <div className="how-outline" data-show={s.hover || s.popup || undefined} style={box(inset(rect("revenue"), -3))} />
          <Pin name="1" size={22} corner="bl" className="how-pin" data-show={s.pin || undefined}
            style={{ left: rect("revenue").x + rect("revenue").width - 6, top: rect("revenue").y - 16 }} />

          <div className="how-popup" data-show={s.popup || undefined} style={{ left: rect("revenue").x, top: rect("revenue").y + rect("revenue").height + 8 }}>
            <div className="how-popup-head">div "Revenue"</div>
            <div className="how-popup-input" data-cursor="ibeam">{s.typed}<span className="how-caret" /></div>
            <div className="how-popup-actions">
              <span className="how-popup-hint">Enter to save</span>
              <span className="how-popup-btn how-popup-add" data-target="add" data-cursor="pointer">Add note</span>
            </div>
          </div>

          <div className="how-changes" data-show={s.changes || undefined}>
            <div className="how-changes-head">Changes <span className="how-count">1</span></div>
            <div className="how-note"><span className="how-num">1.1</span><Text className="how-note-text">{NOTE}</Text></div>
            <Button variant="primary" size="medium" className="how-copy" data-target="copy" data-done={s.copied || undefined}
              icon={s.copied ? <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden><path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : undefined}>
              {s.copied ? "Copied" : "Copy prompt"}
            </Button>
          </div>
          <span data-target="rest" className="how-rest" />
        </>
      )}
    </Stage>
  );
}
