// TargetTune — aplicativo para macOS (servidor local embutido, sem Python)
// Serve a pasta Resources/app em http://localhost:8765/ (só neste computador) e abre o app no navegador padrão.
// O navegador só libera microfone e placa de áudio para páginas servidas assim (contexto seguro).
// Encerrar o aplicativo (Cmd+Q) desliga o servidor.
import AppKit

let porta: UInt16 = 8765
let versao = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "dev"
// a versão no endereço evita que o navegador mostre uma página antiga guardada em cache
let endereco = URL(string: "http://localhost:\(porta)/?v=\(versao)")!

/// Servidor de arquivos mínimo, com soquetes comuns: SO_REUSEADDR deixa reabrir o app logo depois de encerrar
/// (o NWListener recusa a porta enquanto houver conexões antigas em TIME_WAIT).
final class Servidor {
  let raiz: URL
  let fila = DispatchQueue(label: "targettune.conexoes", attributes: .concurrent)
  let tipos = [
    "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
    "json": "application/json; charset=utf-8", "md": "text/plain; charset=utf-8", "txt": "text/plain; charset=utf-8",
    "png": "image/png", "svg": "image/svg+xml", "ico": "image/x-icon", "webmanifest": "application/manifest+json",
  ]
  init(raiz: URL) { self.raiz = raiz.resolvingSymlinksInPath() }

  /// Abre a porta só em 127.0.0.1. Devolve false se ela estiver ocupada.
  func iniciar() -> Bool {
    let s = socket(AF_INET, SOCK_STREAM, 0)
    guard s >= 0 else { return false }
    var sim: Int32 = 1
    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &sim, socklen_t(MemoryLayout<Int32>.size))
    var e = sockaddr_in()
    e.sin_len = UInt8(MemoryLayout<sockaddr_in>.size); e.sin_family = sa_family_t(AF_INET)
    e.sin_port = porta.bigEndian; e.sin_addr.s_addr = inet_addr("127.0.0.1")
    let r = withUnsafePointer(to: &e) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }
    guard r == 0, listen(s, 64) == 0 else { close(s); return false }
    Thread.detachNewThread { [weak self] in
      while true {
        let c = accept(s, nil, nil)
        if c < 0 { usleep(20_000); continue }
        guard let self = self else { close(c); return }
        self.fila.async { self.atender(c); close(c) }
      }
    }
    return true
  }

  private func atender(_ c: Int32) {
    // conexões "de reserva" do navegador, sem pedido, são fechadas depois de 5 s
    var limite = timeval(tv_sec: 5, tv_usec: 0), sim: Int32 = 1
    setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, &limite, socklen_t(MemoryLayout<timeval>.size))
    setsockopt(c, SOL_SOCKET, SO_SNDTIMEO, &limite, socklen_t(MemoryLayout<timeval>.size))
    setsockopt(c, SOL_SOCKET, SO_NOSIGPIPE, &sim, socklen_t(MemoryLayout<Int32>.size))
    var pedido = Data(), buf = [UInt8](repeating: 0, count: 16384)
    while pedido.range(of: Data("\r\n\r\n".utf8)) == nil {
      let n = recv(c, &buf, buf.count, 0)
      if n <= 0 || pedido.count > 65536 { return }
      pedido.append(contentsOf: buf[0..<n])
    }
    let partes = String(decoding: pedido, as: UTF8.self).components(separatedBy: "\r\n")[0].split(separator: " ")
    guard partes.count >= 2, partes[0] == "GET" || partes[0] == "HEAD" else {
      responder(c, "405 Method Not Allowed", "text/plain", Data(), false); return
    }
    let head = partes[0] == "HEAD"
    var caminho = String(partes[1].split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)[0]).removingPercentEncoding ?? ""
    if caminho == "/" { caminho = "/index.html" }
    let arq = raiz.appendingPathComponent(caminho).standardizedFileURL.resolvingSymlinksInPath()
    var pasta: ObjCBool = false
    // só arquivos de dentro da pasta app
    guard !caminho.contains("\0"), arq.path.hasPrefix(raiz.path + "/"),
          FileManager.default.fileExists(atPath: arq.path, isDirectory: &pasta), !pasta.boolValue,
          let corpo = try? Data(contentsOf: arq) else {
      responder(c, "404 Not Found", "text/plain; charset=utf-8", Data("File not found".utf8), head); return
    }
    responder(c, "200 OK", tipos[arq.pathExtension.lowercased()] ?? "application/octet-stream", corpo, head)
  }

  private func responder(_ c: Int32, _ status: String, _ tipo: String, _ corpo: Data, _ semCorpo: Bool) {
    var r = Data("HTTP/1.1 \(status)\r\nContent-Type: \(tipo)\r\nContent-Length: \(corpo.count)\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n".utf8)
    if !semCorpo { r.append(corpo) }
    r.withUnsafeBytes { p in
      var feito = 0
      while feito < p.count {
        let n = send(c, p.baseAddress! + feito, p.count - feito, 0)
        if n <= 0 { return }
        feito += n
      }
    }
    shutdown(c, SHUT_WR)
  }
}

final class App: NSObject, NSApplicationDelegate {
  var servidor: Servidor?
  var atividade: NSObjectProtocol?
  var pronto = false

  func applicationDidFinishLaunching(_ n: Notification) {
    montarMenu()
    guard let raiz = Bundle.main.resourceURL?.appendingPathComponent("app"),
          FileManager.default.fileExists(atPath: raiz.appendingPathComponent("index.html").path) else {
      avisar("TargetTune is incomplete", "Download the installer again and drag TargetTune to the Applications folder."); NSApp.terminate(nil); return
    }
    if !conferirLocal() { NSApp.terminate(nil); return }
    // sem isto o macOS pode "adormecer" o servidor com o app em segundo plano
    atividade = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "TargetTune local server")
    let s = Servidor(raiz: raiz); servidor = s
    if s.iniciar() { pronto = true; abrir(); oferecerAtalho() } else { portaOcupada() }
  }

  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { if pronto { abrir() }; return false }
  func applicationDockMenu(_ a: NSApplication) -> NSMenu? {
    let m = NSMenu(); m.addItem(withTitle: "Open in browser", action: #selector(abrir), keyEquivalent: "").target = self; return m
  }

  @objc func abrir() { NSWorkspace.shared.open(endereco) }

  /// Aberto de dentro do .dmg ou da pasta Downloads: orienta a instalar.
  func conferirLocal() -> Bool {
    let p = Bundle.main.bundlePath
    guard p.hasPrefix("/Volumes/") || p.contains("/AppTranslocation/") else { return true }
    let a = NSAlert()
    a.messageText = "Install TargetTune before using it"
    a.informativeText = "Drag TargetTune to the Applications folder and open it from there."
    a.addButton(withTitle: "Quit"); a.addButton(withTitle: "Use without installing")
    NSApp.activate(ignoringOtherApps: true)
    return a.runModal() == .alertSecondButtonReturn
  }

  /// Porta em uso: se já for o TargetTune, só abre a janela.
  func portaOcupada() {
    var req = URLRequest(url: endereco); req.timeoutInterval = 3; req.cachePolicy = .reloadIgnoringLocalCacheData
    URLSession.shared.dataTask(with: req) { d, _, _ in
      let nosso = d.map { String(decoding: $0, as: UTF8.self).contains("<title>TargetTune") } ?? false
      DispatchQueue.main.async {
        if nosso { self.abrir() } else {
          self.avisar("TargetTune could not open", "Port \(porta) is in use by another program. Close it and open TargetTune again.")
        }
        NSApp.terminate(nil)
      }
    }.resume()
  }

  /// Na primeira vez que roda instalado, oferece o atalho na Mesa.
  func oferecerAtalho() {
    let chave = "atalhoOferecido", d = UserDefaults.standard
    guard !d.bool(forKey: chave), Bundle.main.bundlePath.contains("/Applications/") else { return }
    d.set(true, forKey: chave)
    let a = NSAlert()
    a.messageText = "Create a Desktop shortcut?"
    a.informativeText = "TargetTune is also in the Applications folder. Keep it open while you use the page in the browser: when you quit it, the page stops loading."
    a.addButton(withTitle: "Create shortcut"); a.addButton(withTitle: "Not now")
    NSApp.activate(ignoringOtherApps: true)
    if a.runModal() == .alertFirstButtonReturn { criarAtalho() }
  }

  @objc func criarAtalho() {
    do {
      let mesa = try FileManager.default.url(for: .desktopDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
      let destino = mesa.appendingPathComponent("TargetTune")
      if FileManager.default.fileExists(atPath: destino.path) { avisar("There is already a TargetTune item on the Desktop", "Nothing was changed."); return }
      let b = try Bundle.main.bundleURL.bookmarkData(options: .suitableForBookmarkFile, includingResourceValuesForKeys: nil, relativeTo: nil)
      try URL.writeBookmarkData(b, to: destino)
    } catch { avisar("Could not create the shortcut", error.localizedDescription) }
  }

  func avisar(_ titulo: String, _ texto: String) {
    let a = NSAlert(); a.messageText = titulo; a.informativeText = texto
    NSApp.activate(ignoringOtherApps: true); a.runModal()
  }

  @objc func sobre() {
    let centro = NSMutableParagraphStyle(); centro.alignment = .center
    let t = NSMutableAttributedString(string: "Contact and partnerships:\nhelthonfarias@yahoo.com.br", attributes: [.font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.labelColor, .paragraphStyle: centro])
    t.addAttribute(.link, value: "mailto:helthonfarias@yahoo.com.br", range: (t.string as NSString).range(of: "helthonfarias@yahoo.com.br"))
    NSApp.activate(ignoringOtherApps: true); NSApp.orderFrontStandardAboutPanel(options: [.credits: t])
  }

  func montarMenu() {
    let barra = NSMenu(), item = NSMenuItem(), m = NSMenu()
    m.addItem(withTitle: "About TargetTune", action: #selector(sobre), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: "Open in browser", action: #selector(abrir), keyEquivalent: "o").target = self
    m.addItem(withTitle: "Create Desktop shortcut", action: #selector(criarAtalho), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: "Quit TargetTune", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    item.submenu = m; barra.addItem(item); NSApp.mainMenu = barra
  }
}

let app = NSApplication.shared
let delegado = App()
app.delegate = delegado
app.setActivationPolicy(.regular)
app.run()
