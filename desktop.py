"""Windows and macOS desktop entry point. No external browser or fixed HTTP port."""
import ctypes
import hashlib
import queue
import secrets
import sys
import threading
import traceback

import office


class DesktopHandler(office.Handler):
    """Serve the initial page only through a per-launch capability URL."""
    def do_GET(self):
        if self.path == self.server.start_path:
            self.path = "/"
        elif self.path.split("?")[0] not in ("/app.js", "/style.css", "/mark.svg", "/events"):
            return self.send_error(404)
        super().do_GET()

    def end_headers(self):
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()


def run():
    if sys.platform == "darwin":
        return _serve()

    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateEventW.restype = wintypes.HANDLE
    kernel.SetEvent.argtypes = [wintypes.HANDLE]
    kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    key = hashlib.sha256(str(office.DB.resolve()).casefold().encode()).hexdigest()[:24]
    event = kernel.CreateEventW(None, False, False, "Local\\AgentOffice-" + key)
    if not event:
        raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error() == 183:
        kernel.SetEvent(event)
        kernel.CloseHandle(event)
        return
    ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("AgentOffice.Workspace")
    try:
        _serve(lambda: kernel.WaitForSingleObject(event, 0) == 0)
    finally:
        kernel.CloseHandle(event)


def _serve(requested=None):
    with office.workspace_lock(), office.LocalServer(("127.0.0.1", 0), DesktopHandler) as server:
        server.start_path = "/" + secrets.token_urlsafe(32)
        office.boot()
        office.providers.refresh_auth_async()
        office.providers.refresh_quota_async(on_done=lambda: office.broadcast("auth", {}))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            show("http://" + server.apphost + server.start_path, requested)
        finally:
            office.on_result = None
            office.on_minimize = None
            office.close_sse()
            server.shutdown()


def compute_window_bounds(work_areas, primary_area, saved_bounds=None, default_size=(1240, 800), min_size=(820, 580)):
    """Compute safe initial window (x, y, w, h) clamped inside available monitor work areas."""
    px, py, pw, ph = primary_area
    areas = list(work_areas) if work_areas else [primary_area]

    def clamp_to_area(area, x, y, w, h, center=False):
        ax, ay, aw, ah = area
        margin_w = 24 if aw > min_size[0] + 48 else 0
        margin_h = 24 if ah > min_size[1] + 48 else 0
        max_w = max(min(aw, min_size[0]), aw - margin_w)
        max_h = max(min(ah, min_size[1]), ah - margin_h)
        cw = min(max(w, min(min_size[0], aw)), aw if not center else max_w)
        ch = min(max(h, min(min_size[1], ah)), ah if not center else max_h)
        if center:
            cx = ax + max(0, (aw - cw) // 2)
            cy = ay + max(0, (ah - ch) // 2)
        else:
            cx = min(max(x, ax), ax + max(0, aw - cw))
            cy = min(max(y, ay), ay + max(0, ah - ch))
        return int(cx), int(cy), int(cw), int(ch)

    if isinstance(saved_bounds, dict):
        try:
            sx = int(saved_bounds["x"])
            sy = int(saved_bounds["y"])
            sw = int(saved_bounds["w"])
            sh = int(saved_bounds["h"])
            if sw >= 400 and sh >= 300:
                cx = sx + sw // 2
                cy = sy + sh // 2
                best = None
                for area in areas:
                    ax, ay, aw, ah = area
                    if ax <= cx <= ax + aw and ay <= cy <= ay + ah:
                        best = area
                        break
                if best is None:
                    # Check if any meaningful overlap exists; if monitor removed, fall back to primary
                    best_overlap = 0
                    for area in areas:
                        ax, ay, aw, ah = area
                        ow = max(0, min(sx + sw, ax + aw) - max(sx, ax))
                        oh = max(0, min(sy + sh, ay + ah) - max(sy, ay))
                        if ow * oh > best_overlap:
                            best_overlap = ow * oh
                            best = area
                    if best_overlap < 100 * 100:
                        best = None
                if best is not None:
                    return clamp_to_area(best, sx, sy, sw, sh, center=False)
        except (KeyError, ValueError, TypeError):
            pass

    return clamp_to_area(primary_area, px, py, default_size[0], default_size[1], center=True)


def _get_windows_work_areas():
    """Return logical (x, y, w, h) work areas respecting Windows taskbar and DPI scaling."""
    from ctypes import wintypes

    class RECT(ctypes.Structure):
        _fields_ = [("left", wintypes.LONG), ("top", wintypes.LONG), ("right", wintypes.LONG), ("bottom", wintypes.LONG)]

    rect = RECT()
    scale = 1.0
    try:
        user32 = ctypes.windll.user32
        if hasattr(user32, "GetDpiForSystem"):
            dpi = user32.GetDpiForSystem()
            if dpi and dpi > 0:
                scale = dpi / 96.0
        if user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(rect), 0):
            # SystemParametersInfoW returns physical pixels when DPI-aware, logical when unaware;
            # compute conservative logical bounds so the initial window never overflows scaled displays.
            w = int(round((rect.right - rect.left) / scale)) if scale > 1.0 and (rect.right - rect.left) >= 1600 else (rect.right - rect.left)
            h = int(round((rect.bottom - rect.top) / scale)) if scale > 1.0 and (rect.bottom - rect.top) >= 900 else (rect.bottom - rect.top)
            x = int(round(rect.left / scale)) if scale > 1.0 else rect.left
            y = int(round(rect.top / scale)) if scale > 1.0 else rect.top
            if w >= 640 and h >= 480:
                primary = (x, y, w, h)
                return [primary], primary
    except Exception:
        pass
    fallback = (0, 0, 1280, 720)
    return [fallback], fallback


def compute_min_size(window_size, desired_min=(820, 580)):
    """Ensure min_size never exceeds the clamped window size on tiny or high-DPI screens."""
    w, h = window_size
    return (min(int(desired_min[0]), int(w)), min(int(desired_min[1]), int(h)))


def _has_active_work():
    with office.LOCK:
        return any(office.e.pending(t) or office.e.active_run(t) for t in office.read()["tasks"])


def _mac_bounds(frame):
    return tuple(map(int, (frame.origin.x, frame.origin.y, frame.size.width, frame.size.height)))


def _get_mac_work_areas():
    from AppKit import NSApplication, NSScreen

    NSApplication.sharedApplication()
    areas = [_mac_bounds(screen.visibleFrame()) for screen in NSScreen.screens()]
    return areas, _mac_bounds(NSScreen.mainScreen().visibleFrame())


def _attach_mac(win, bounds):
    import AppKit
    from PyObjCTools import AppHelper

    def set_frame():
        # Cocoa의 왼쪽 아래 원점을 그대로 저장해 보조 모니터에서도 좌표를 유지합니다.
        win.native.setFrame_display_(AppKit.NSMakeRect(*bounds), True)

    def before_close():
        if _has_active_work():
            win.minimize()
            return False
        if not win.native.styleMask() & AppKit.NSWindowStyleMaskFullScreen:
            x, y, w, h = _mac_bounds(win.native.frame())
            office.write_prefs({"win_bounds": {"x": x, "y": y, "w": w, "h": h}})

    def notify():
        if not win.native.isKeyWindow():
            AppKit.NSApp.requestUserAttention_(AppKit.NSInformationalRequest)

    office.on_result = lambda agent, status: AppHelper.callAfter(notify)
    office.on_minimize = win.minimize
    win.events.before_show += set_frame
    win.events.closing += before_close


def show(url, requested):
    import webview

    webview.settings["ALLOW_DOWNLOADS"] = True
    prefs = office.read_prefs()
    bg = "#0f1115" if prefs.get("theme") == "dark" else "#f8f9fb"
    mac = sys.platform == "darwin"
    areas, primary = _get_mac_work_areas() if mac else _get_windows_work_areas()
    wx, wy, ww, wh = compute_window_bounds(areas, primary, prefs.get("win_bounds"))
    mw, mh = compute_min_size((ww, wh))
    win = webview.create_window(
        "Agent Office",
        url,
        x=None if mac else wx,
        y=None if mac else wy,
        width=ww,
        height=wh,
        min_size=(mw, mh),
        background_color=bg,
    )
    if mac:
        _attach_mac(win, (wx, wy, ww, wh))
        webview.start(gui="cocoa", private_mode=True)
        return

    notices = queue.SimpleQueue()
    office.on_result = lambda agent, status: notices.put((agent, status))
    handles = []

    def minimize_to_tray():
        if handles:
            win.hide()

    office.on_minimize = minimize_to_tray

    def attach():
        import System.Drawing as drawing
        import System.Windows.Forms as forms
        form = win.native
        # Re-clamp against live WinForms Screen.AllScreens (handles multi-monitor & exact DPI working area)
        try:
            wf_areas = [
                (s.WorkingArea.X, s.WorkingArea.Y, s.WorkingArea.Width, s.WorkingArea.Height)
                for s in forms.Screen.AllScreens
            ]
            ps = forms.Screen.PrimaryScreen.WorkingArea
            wf_primary = (ps.X, ps.Y, ps.Width, ps.Height)
            cx, cy, cw, ch = compute_window_bounds(wf_areas, wf_primary, prefs.get("win_bounds"))
            form.StartPosition = forms.FormStartPosition.Manual
            form.Bounds = drawing.Rectangle(cx, cy, cw, ch)
        except Exception:
            pass
        tray = forms.NotifyIcon()
        icon_path = office.ROOT / "AgentOffice.ico"
        if form.Icon is not None:
            tray.Icon = form.Icon
        elif icon_path.exists():
            tray.Icon = drawing.Icon(str(icon_path))
        tray.Text = "Agent Office"
        menu = forms.ContextMenuStrip()
        timer = forms.Timer()
        timer.Interval = 450

        def restore(*_):
            form.Show()
            if form.WindowState == forms.FormWindowState.Minimized:
                form.WindowState = forms.FormWindowState.Normal
            form.BringToFront()
            form.Activate()

        def quit_app(*_):
            form.Close()

        def before_close():
            if _has_active_work():
                form.Hide()
                tray.ShowBalloonTip(4000, "Agent Office", "AI 작업 중에는 트레이에서 계속 실행됩니다.",
                                    forms.ToolTipIcon.Info)
                return False
            try:
                if form.WindowState == forms.FormWindowState.Normal:
                    b = form.Bounds
                    if b.Width >= 600 and b.Height >= 400:
                        office.write_prefs({"win_bounds": {"x": int(b.X), "y": int(b.Y), "w": int(b.Width), "h": int(b.Height)}})
            except Exception:
                pass
            timer.Stop()
            tray.Visible = False
            tray.Dispose()

        def poll(*_):
            if requested():
                restore()
            while not notices.empty():
                agent, status = notices.get_nowait()
                if not form.ContainsFocus:
                    text = {"ok": "응답이 도착했습니다.", "quota": "사용 한도에 도달했습니다."}.get(
                        status, "실행 결과를 확인하세요.")
                    tray.ShowBalloonTip(4000, "Agent Office", agent + " · " + text,
                                        forms.ToolTipIcon.Info)

        menu.Items.Add("Agent Office 열기").Click += restore
        menu.Items.Add("트레이로 숨기기").Click += lambda *_: form.Hide()
        menu.Items.Add("종료").Click += quit_app
        tray.ContextMenuStrip = menu
        tray.DoubleClick += restore
        tray.BalloonTipClicked += restore
        tray.Visible = True
        timer.Tick += poll
        timer.Start()
        win.events.closing += before_close
        handles.extend((tray, timer, menu))

    win.events.before_show += attach
    webview.start(gui="edgechromium", icon=str(office.ROOT / "AgentOffice.ico"),
                  private_mode=True)


if __name__ == "__main__":
    try:
        run()
    except Exception as exc:
        if sys.stderr:
            traceback.print_exc()
        if sys.platform == "darwin":
            from AppKit import NSAlert, NSApplication
            NSApplication.sharedApplication()
            alert = NSAlert.alloc().init()
            alert.setMessageText_("Agent Office를 열 수 없습니다.")
            alert.setInformativeText_(str(exc))
            alert.runModal()
        elif sys.platform == "win32":
            ctypes.windll.user32.MessageBoxW(None, "앱을 열 수 없습니다.\n" + str(exc), "Agent Office", 16)
        sys.exit(1)
