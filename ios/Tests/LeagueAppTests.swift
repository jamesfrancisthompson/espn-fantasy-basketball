import UIKit
import WebKit
import XCTest

final class LeagueAppTests: XCTestCase {
    @MainActor
    private func webView(in view: UIView) -> WKWebView? {
        if let browser = view as? WKWebView { return browser }
        for child in view.subviews {
            if let browser = webView(in: child) { return browser }
        }
        return nil
    }

    @MainActor
    private func launchedInterface() async throws -> WKWebView {
        for _ in 0..<150 {
            for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
                for window in scene.windows where window.isKeyWindow {
                    if let browser = webView(in: window),
                       (try? await browser.evaluateJavaScript("!!document.querySelector('nav [data-page=rankings]')")) as? Bool == true {
                        return browser
                    }
                }
            }
            try await Task.sleep(nanoseconds: 200_000_000)
        }
        throw NSError(domain: "CourtviewTests", code: 1, userInfo: [
            NSLocalizedDescriptionKey: "The installed app did not open its league interface."
        ])
    }

    @MainActor
    func testSyncedLeagueOnIPhone() async throws {
        let browser = try await launchedInterface()
        XCTAssertEqual(browser.url?.host, "courtview.invalid")
        // Exercise the controls rendered by the installed app, including its bundled modules and data.
        let checks = """
            const find = selector => {
                const node = document.querySelector(selector);
                if (!node) throw Error("Missing control: " + selector);
                return node;
            };
            const check = (condition, description) => {
                if (!condition) throw Error(description);
            };
            const chooseHalfLife = days => {
                const picker = find('#half-life');
                picker.value = days;
                picker.dispatchEvent(new Event('change', { bubbles: true }));
            };
            find('nav > button').click();
            chooseHalfLife('30');
            const unchecked = [...document.querySelectorAll('[name=rank-category]:not(:checked)')].map(input => input.value);
            for (const category of unchecked) {
                find('[name=rank-category][value=' + category + ']').click();
            }
            const footer = find('footer').innerText;
            const synced = new Date('2026-12-02T12:00:00Z').toLocaleString();
            check(footer.includes('Club <1> · Synced ' + synced), 'Team or roster sync time differs');

            for (const [mode, impact] of [['agents', 'Add/drop impact'], ['trades', 'Trade impact']]) {
                find('[name=move-mode][value=' + mode + ']').click();
                const row = find('.move button');
                const expected = [...row.querySelectorAll('.move-player strong')].map(el => el.textContent);
                row.click();
                const actual = [...document.querySelectorAll('.comparison-player button span')].map(el => el.textContent);
                check(expected.length === 2 && expected.every((name, index) => name === actual[index]), mode + ' pair differs');
                check(find('.move-detail').innerText.includes(impact), impact);
                find('nav > button').click();
            }

            find('[data-page=rankings]').click();
            chooseHalfLife('15');
            find('#rank-filter summary').click();
            find('[data-action=espn-categories]').click();
            check(find('#rank-filter summary').innerText.includes('8 categories'), 'Rankings category filter');
            find('.list-table [data-compare]').click();
            check(find('#half-life').value === '15' && document.querySelectorAll('.comparison-table tbody tr').length === 8,
                  'Comparison did not retain ranking filters');

            find('[data-page=teams]').click();
            const row = find('.standings-table .mine-row');
            check(row.innerText.includes('Club <1>') && row.querySelector('.rank-number'), 'Category standings');
            find('[data-page=projector]').click();
            check(find('main h2').textContent === 'Club <1> vs. Club <2>', 'Scheduled opponent');
            check(find('main').innerText.includes('1000 trials') && find('.projection-table tbody').innerText.includes('Overall'),
                  'Scheduled matchup forecast');
            """
        _ = try await browser.evaluateJavaScript("(() => { \(checks)\nreturn true; })()")
    }
}
