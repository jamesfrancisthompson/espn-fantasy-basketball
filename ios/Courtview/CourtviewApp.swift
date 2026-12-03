import SwiftUI
import UIKit
import WebKit

@main
struct CourtviewApp: App {
    var body: some Scene {
        WindowGroup {
            CourtviewInterface()
                .preferredColorScheme(.light)
        }
    }
}

private struct CourtviewInterface: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CourtviewInterfaceController { CourtviewInterfaceController() }
    func updateUIViewController(_ controller: CourtviewInterfaceController, context: Context) {}
    static func dismantleUIViewController(_ controller: CourtviewInterfaceController, coordinator: ()) {
        controller.detachExporter()
    }
}

private final class CourtviewInterfaceController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler, UIDocumentPickerDelegate {
    // A stable, reserved origin gives WebKit persistent localStorage and IndexedDB.
    // The response is supplied from the signed app bundle.
    private let origin = URL(string: "https://courtview.invalid/")!
    private var browser: WKWebView!
    private var exportDirectory: URL?

    override func viewDidLoad() {
        super.viewDidLoad()
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "exportJSON")
        browser = WKWebView(frame: .zero, configuration: configuration)
        browser.navigationDelegate = self
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.backgroundColor = .systemBackground
        view.addSubview(browser)
        let area = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.topAnchor.constraint(equalTo: area.topAnchor),
            browser.bottomAnchor.constraint(equalTo: area.bottomAnchor),
            browser.leadingAnchor.constraint(equalTo: area.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: area.trailingAnchor)
        ])
        NotificationCenter.default.addObserver(self, selector: #selector(checkForUpdates),
                                               name: UIScene.didActivateNotification, object: nil)
        loadCourtviewInterface()
    }

    @objc private func checkForUpdates() {
        browser.evaluateJavaScript("window.dispatchEvent(new Event('courtview-active'))")
    }

    func detachExporter() {
        browser?.configuration.userContentController.removeScriptMessageHandler(forName: "exportJSON")
    }

    private func loadCourtviewInterface() {
        guard let url = Bundle.main.url(forResource: "interface", withExtension: "html"),
              let document = try? Data(contentsOf: url, options: .mappedIfSafe) else {
            showError("The app interface could not be opened. Rebuild the app with its season and schedule snapshots.")
            return
        }
        let response = URLResponse(url: origin, mimeType: "text/html",
                                   expectedContentLength: document.count, textEncodingName: "utf-8")
        browser.loadSimulatedRequest(URLRequest(url: origin), response: response, responseData: document)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loadCourtviewInterface() }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        decisionHandler(url?.scheme == origin.scheme && url?.host == origin.host ? .allow : .cancel)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == origin.host,
              presentedViewController == nil,
              let body = message.body as? [String: String],
              let name = body["name"], ["courtview-game-logs.json", "courtview-roster.json"].contains(name),
              let json = body["json"] else { return }
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            exportDirectory = directory
            let file = directory.appendingPathComponent(name)
            try Data(json.utf8).write(to: file, options: .atomic)
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            present(picker, animated: true)
        } catch {
            cleanExport()
            showError(error.localizedDescription)
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { cleanExport() }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        cleanExport()
    }

    private func cleanExport() {
        if let exportDirectory { try? FileManager.default.removeItem(at: exportDirectory) }
        exportDirectory = nil
    }

    private func showError(_ message: String) {
        DispatchQueue.main.async { [weak self] in
            let alert = UIAlertController(title: "Courtview", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            self?.present(alert, animated: true)
        }
    }
}
