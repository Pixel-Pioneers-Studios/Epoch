// Real input from macOS itself, for checks a dispatched DevTools event can't make (pointer lock in a headed window, Esc).
// Built once by tools/playtest/osinput.mjs. Every line on stdin is one command; each answers one line on stdout.
//   trusted              "yes" if this process may post events (System Settings > Privacy > Accessibility), else "no"
//   activate PID         bring that app to the front
//   front                pid of the frontmost app
//   click X Y            left click at screen point X,Y (points, from the top left of the main screen)
//   move DX DY           move the mouse by DX,DY (the deltas a locked pointer reports)
//   esc                  press and release Escape
import AppKit
import ApplicationServices

setbuf(stdout, nil)
let src = CGEventSource(stateID: .hidSystemState)
func post(_ e: CGEvent?) { e?.post(tap: .cghidEventTap) }
func here() -> CGPoint { CGEvent(source: nil)?.location ?? .zero }

while let line = readLine() {
  let w = line.split(separator: " ").map(String.init)
  guard let cmd = w.first else { continue }
  let n = w.dropFirst().compactMap { Double($0) }
  switch cmd {
  case "trusted":
    print(AXIsProcessTrusted() ? "yes" : "no")
  case "activate":
    let app = NSRunningApplication(processIdentifier: pid_t(n.first ?? 0))
    print(app?.activate(options: [.activateAllWindows]) == true ? "ok" : "no app")
  case "front":
    print(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1)
  case "click" where n.count == 2:
    let p = CGPoint(x: n[0], y: n[1])
    post(CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left))
    usleep(80_000)
    post(CGEvent(mouseEventSource: src, mouseType: .leftMouseDown, mouseCursorPosition: p, mouseButton: .left))
    usleep(60_000)
    post(CGEvent(mouseEventSource: src, mouseType: .leftMouseUp, mouseCursorPosition: p, mouseButton: .left))
    print("ok")
  case "move" where n.count == 2:
    let p = here()
    let e = CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: p.x + n[0], y: p.y + n[1]), mouseButton: .left)
    e?.setIntegerValueField(.mouseEventDeltaX, value: Int64(n[0]))
    e?.setIntegerValueField(.mouseEventDeltaY, value: Int64(n[1]))
    post(e)
    print("ok")
  case "esc":
    post(CGEvent(keyboardEventSource: src, virtualKey: 53, keyDown: true))
    usleep(50_000)
    post(CGEvent(keyboardEventSource: src, virtualKey: 53, keyDown: false))
    print("ok")
  default:
    print("unknown")
  }
}
