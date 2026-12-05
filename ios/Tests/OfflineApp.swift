// Run against the output of scripts/package-ios.mjs on macOS.
import AppKit
import WebKit

private struct CheckFailed: Error { let message: String }

@main
struct OfflineApp {
    @MainActor static func main() async throws {
        _ = NSApplication.shared
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        // Exercise the real Data Manager and cache without an external host.
        let mockHost = """
            if (!localStorage.getItem('courtview.workspace.v1')) {
                localStorage.setItem('courtview.workspace.v1', JSON.stringify({ windowMode:'custom', start:'2026-11-01', end:'2026-11-01' }));
            }
            window.feedRequests = 0;
            window.fetch = async url => {
                window.feedRequests++;
                if (localStorage.getItem('verifyOffline')) throw Error('Offline');
                const season = { ...courtviewResources.season, source: 'Hosted verification' };
                if (window.rosterTime) season.scheduledLeague = {
                    teams: {mine: window.fixtureTeam || 'Fixture team'}, ownership: {},
                    report: {team: window.fixtureTeam || 'Fixture team', at: window.rosterTime, proposals: {}}
                };
                if (!['https://feed.test/data/', 'https://feed.test/alternate/'].includes(new URL('.', url).href))
                    throw Error('Unexpected directory');
                if (new URL(url).pathname.endsWith('/season.json')) return Response.json(season);
                if (new URL(url).pathname.endsWith('/schedule.json'))
                    return Response.json(window.badFixtures ? {} : courtviewResources.schedule);
                throw new Error('Unexpected request');
            };
            """
        config.userContentController.addUserScript(WKUserScript(source: mockHost, injectionTime: .atDocumentStart,
                                                               forMainFrameOnly: true))
        let url = URL(string: "https://courtview.invalid/")!
        let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))

        func waitFor(_ expression: String, in web: WKWebView) async throws {
            for _ in 0..<80 {
                if (try? await web.evaluateJavaScript(expression)) as? Bool == true { return }
                try await Task.sleep(nanoseconds: 100_000_000)
            }
            throw CheckFailed(message: "Timed out waiting for " + expression)
        }

        func openApp() async throws -> WKWebView {
            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 800), configuration: config)
            let response = URLResponse(url: url, mimeType: "text/html",
                                       expectedContentLength: data.count, textEncodingName: "utf-8")
            web.loadSimulatedRequest(URLRequest(url: url), response: response, responseData: data)
            try await waitFor("!!document.querySelector('[data-page=rankings]')", in: web)
            return web
        }

        let web = try await openApp()
        try await waitFor("!!courtviewResources.season.scheduledLeague || document.querySelector('#roster-status')?.textContent === 'Example league'", in: web)
        try await waitFor("[...document.querySelectorAll('.masthead nav button')].map(b=>b.textContent).join('|') === 'Moves|Compare Players|Player Rankings|Matchup Projector|Power Rankings' && !document.querySelector('h1, .brand, .masthead nav details') && document.querySelector('[name=move-mode]:checked').value === 'agents'", in: web)
        for page in ["agents", "trades"] {
            _ = try await web.evaluateJavaScript("document.querySelector('[name=move-mode][value=\(page)]').click()")
            let result = try await web.evaluateJavaScript("""
                (() => {
                    const move = document.querySelector('.move');
                    if (document.querySelector('h1, .brand') ||
                        document.querySelector('[name=move-mode]:checked').value !== '\(page)' ||
                        document.querySelector('.portrait') ||
                        document.documentElement.scrollWidth > innerWidth) return false;
                    if (!courtviewResources.season.scheduledLeague &&
                        document.querySelector('#roster-status')?.textContent !== 'Example league') return false;
                    if ('\(page)' === 'trades' &&
                        !document.querySelector('details.explain p')?.textContent.includes('availability-adjusted')) return false;
                    if (!move) return !!document.querySelector('.empty');
                    const players = [...move.querySelectorAll('.move-player strong')].map(el => el.textContent);
                    if (move.querySelector('summary') || !move.querySelector('button.move-grid')) return false;
                    move.querySelector('.incoming strong').click();
                    const detail = document.querySelector('.move-detail');
                    if (!detail || !detail.innerText.includes('You get') ||
                        !detail.querySelector('.trade-odds caption').textContent.includes('category') ||
                        detail.querySelectorAll('.trade-odds tbody tr').length < 1 ||
                        !document.querySelector('.comparison-table + .move-detail')) return false;
                    return players.every((name, i) =>
                        name === document.querySelectorAll('.comparison-player button span')[i].textContent);
                })()
                """)
            guard result as? Bool == true else { throw CheckFailed(message: "Paired recommendation: \(page)") }
            _ = try await web.evaluateJavaScript("document.querySelector('nav > button').click()")
            try await waitFor("document.querySelector('[name=move-mode]:checked').value === '\(page)'", in: web)
        }
        _ = try await web.evaluateJavaScript("""
            const chooseLife = value => {
                const select = document.querySelector('#half-life');
                (value === '15' ? select : document.querySelector('nav button')).focus();
                const previousFocus = document.activeElement;
                select.value = value;
                select.dispatchEvent(new Event('change', { bubbles: true }));
                if (document.querySelector('#half-life') !== select || document.activeElement !== previousFocus)
                    throw Error('Half-life selection replaced the picker or moved focus');
                if (select.closest('.time-control').querySelector('.filter-value').textContent.trim() !== value + ' days')
                    throw Error('Displayed half-life did not update');
            };
            if (document.querySelector('#half-life').value !== '30') throw Error('Default half-life');
            chooseLife('15');
            document.querySelector('#rank-filter summary').click();
            document.querySelector('[data-action=espn-categories]').click();
            if (document.querySelector('#half-life').value !== '15' ||
                document.querySelector('[name=rank-category][value=tov]').checked ||
                document.querySelectorAll('[name=rank-category]:checked').length !== 8) throw Error('ESPN eight-category preset');
            document.querySelector('#rank-filter summary').click();
            document.querySelector('[name=rank-category][value=tov]').click();
            chooseLife('30');
            document.querySelector('#rank-filter summary').click();
            document.querySelector('[name=rank-category][value=tov]').click();
            if (!document.querySelector('#rank-filter').open) throw Error('Category dropdown closed');
            document.querySelector('[name=move-mode][value=agents]').click();
            """)
        try await waitFor("location.hash === '#agents' && document.querySelector('#half-life').value === '30' && document.querySelector('#rank-filter summary').innerText.includes('8 categories')", in: web)
        _ = try await web.evaluateJavaScript("history.back()")
        try await waitFor("location.hash === '#trades' && document.querySelector('[name=move-mode]:checked').value === 'trades' && document.querySelector('#half-life').value === '30' && document.querySelector('#rank-filter summary').innerText.includes('8 categories')", in: web)
        let screens = [("compare", "Compare Players"),
                       ("rankings", "Player Rankings"), ("teams", "Power Rankings"),
                       ("projector", "Matchup Projector")]
        for (page, title) in screens {
            let verified = try await web.evaluateJavaScript("""
                (() => {
                    document.querySelector('.masthead [data-page=\(page)]').click();
                    const current = document.querySelector('.masthead [aria-current="page"]');
                    return current.innerText === '\(title)' &&
                        document.querySelector('main').getAttribute('aria-label') === current.innerText &&
                        document.title === current.innerText + ' · Courtview' &&
                        !document.querySelector('main h1, main nav') &&
                        document.documentElement.scrollWidth <= innerWidth &&
                        ('\(page)' !== 'teams' || !!document.querySelector('.standings-table .mine-row'));
                })()
                """)
            guard verified as? Bool == true else { throw CheckFailed(message: page) }
        }

        _ = try await web.callAsyncJavaScript("""
            const { freeAgentRatings } = await import('courtview/free-agent-ratings.js');
            const { keys } = await import('courtview/model.js');
            const season = courtviewResources.season;
            const pool = season.raterPlayerIds ? new Set(season.raterPlayerIds) : null;
            const ratings = freeAgentRatings(season.players, season.asOf, 30, keys.filter(k => k !== 'tov'), pool, 0, [], courtviewResources.schedule);
            document.querySelector('.masthead [data-page=rankings]').click();
            const table = [...document.querySelectorAll('.list-table tbody tr')];
            if (!table.length || table.length !== Math.min(25, ratings.length)) throw Error('Ranker page size');
            table.forEach((tr,i) => {
                const r = ratings[i];
                if (tr.querySelector('[data-compare]').dataset.compare !== r.player.id ||
                    tr.cells[0].textContent !== '#' + r.rank || tr.cells[2].textContent !== String(r.gp) ||
                    tr.cells[3].textContent !== r.score.toFixed(2) ||
                    tr.cells[4].textContent !== Math.round(100 * r.availability) + '%') throw Error('Projected ranking mismatch');
            });
            table[0].querySelector('[data-compare]').click();
            const card = document.querySelectorAll('.comparison-player')[1];
            if (document.querySelector('.comparison-table').getBoundingClientRect().bottom > innerHeight || document.documentElement.scrollWidth > innerWidth)
                throw Error('Player averages exceed phone viewport');
            if (document.querySelectorAll('.comparison-table thead th').length !== 3) throw Error('Comparison column count');
            const r = ratings[0];
            const a = ratings.find(row => row.player.name === document.querySelector('.comparison-player button span').textContent);
            for (const tr of document.querySelectorAll('.comparison-table tbody tr')) {
                const labels = {Points:'pts',Rebounds:'reb',Assists:'ast',Steals:'stl',Blocks:'blk','3PM':'fg3m','FG%':'fg','FT%':'ft',Turnovers:'tov'};
                const key = labels[tr.cells[0].textContent], isPct = ['fg','ft'].includes(key);
                const v = parseFloat(tr.cells[2].textContent);
                if (r.stats[key] != null && Math.abs(v - r.stats[key] * (isPct ? 100 : 1)) > 0.05001) throw Error('Weighted category ' + key);
                if (a && a.stats[key] != null && r.stats[key] != null) {
                    const delta = (a.stats[key] - r.stats[key]) * (key === 'tov' ? -1 : 1);
                    const winners = tr.querySelectorAll('.winning-value');
                    if (Math.abs(delta) < 1e-9 ? winners.length !== 0 :
                        winners.length !== 1 || !tr.cells[delta > 0 ? 1 : 2].contains(winners[0])) throw Error('Comparison highlight ' + key);
                }
            }
            if (!card.innerText.includes('#' + ratings[0].rank + ' · ' + ratings[0].score.toFixed(2) + ' rating'))
                throw Error('Projected comparison mismatch');
            """, arguments: [:], in: nil, contentWorld: .page)

        try await waitFor("!document.querySelector('[data-page=roster],[data-owner]')", in: web)
        _ = try await web.evaluateJavaScript("""
            document.querySelector('[data-action=data]').click();
            const input = document.querySelector('#data-file');
            const transfer = new DataTransfer();
            const season = { ...courtviewResources.season, source: 'Import verification' };
            transfer.items.add(new File([JSON.stringify(season)], 'test.json', {type:'application/json'}));
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            """)
        try await waitFor("!document.querySelector('dialog').open", in: web)
        let reopened = try await openApp()
        let saved = try await reopened.evaluateJavaScript("""
            const saved = JSON.parse(localStorage.getItem('courtview.workspace.v1'));
            document.querySelector('[data-action=data]').click();
            [String(saved.halfLife), document.querySelector('dialog').innerText]
            """) as! [String]
        guard saved[0] == "30", saved[1].contains("Import verification") else {
            throw CheckFailed(message: "Relaunch persistence")
        }
        _ = try await reopened.evaluateJavaScript("""
            document.querySelector('#feed-url').value = 'https://feed.test/data/';
            document.querySelector('[data-action=refresh-feed]').click()
            """)
        try await waitFor("document.querySelector('#feed-status').textContent.includes('Last checked')", in: reopened)
        guard try await reopened.evaluateJavaScript("document.querySelector('dialog').innerText.includes('Import verification')") as? Bool == true else {
            throw CheckFailed(message: "Feed replaced a manual import")
        }
        _ = try await reopened.evaluateJavaScript("document.querySelector('[data-action=restore-data]').click()")
        try await waitFor("!document.querySelector('dialog').open", in: reopened)
        _ = try await reopened.evaluateJavaScript("""
            document.querySelector('[data-action=data]').click();
            window.badFixtures = true;
            document.querySelector('[data-action=refresh-feed]').click()
            """)
        try await waitFor("document.querySelector('#feed-status').textContent.includes('Update failed')", in: reopened)
        let cached = try await openApp()
        _ = try await cached.evaluateJavaScript("document.querySelector('[data-action=data]').click()")
        try await waitFor("document.querySelector('dialog').innerText.includes('Hosted verification') && feedRequests === 0", in: cached)
        _ = try await cached.evaluateJavaScript("""
            const checkedAt = Date.now();
            Date.now = () => checkedAt + 7 * 3600000;
            window.dispatchEvent(new Event('courtview-active'));
            """)
        try await waitFor("feedRequests === 2 && document.querySelector('#feed-status').textContent.includes('Last checked')", in: cached)
        _ = try await cached.evaluateJavaScript("""
            window.rosterTime = '2026-11-01T00:30:00';
            document.querySelector('[data-action=refresh-feed]').click();
            """)
        try await waitFor("document.querySelector('#roster-status')?.textContent === 'Roster freshness unknown' && !document.querySelector('footer').textContent.includes('Invalid Date')", in: cached)
        // Simulate a daily boundary without changing the snapshot or navigating.
        _ = try await cached.evaluateJavaScript("""
            const synced = new Date().getTime() - 3 * 86400000;
            const expires = synced + 86400000;
            window.rosterTime = new Date(synced).toISOString();
            Date.now = () => expires - 1500;
            document.querySelector('[data-action=refresh-feed]').click();
            """)
        try await waitFor("document.querySelector('#roster-status')?.textContent === 'Current roster'", in: cached)
        _ = try await cached.evaluateJavaScript("Date.now = () => expires; void 0")
        try await waitFor("document.querySelector('#roster-status').textContent === 'Stale roster'", in: cached)
        _ = try await cached.evaluateJavaScript("""
            const previousRequests = feedRequests;
            document.querySelector('[data-action=refresh-feed]').click();
            """)
        try await waitFor("feedRequests === previousRequests + 2 && document.querySelector('#feed-status').textContent.includes('Last checked') && document.querySelector('#roster-status').textContent === 'Stale roster'", in: cached)
        _ = try await cached.evaluateJavaScript("""
            window.fixtureTeam = 'Delayed roster';
            window.rosterTime = new Date(synced - 3600000).toISOString();
            document.querySelector('[data-action=refresh-feed]').click();
            """)
        try await waitFor("document.querySelector('#feed-status').textContent.includes('older league roster') && document.querySelector('footer').textContent.includes('Fixture team')", in: cached)
        _ = try await cached.evaluateJavaScript("localStorage.setItem('verifyOffline', '1')")
        let offline = try await openApp()
        try await waitFor("feedRequests > 0 && document.querySelector('#roster-status')?.textContent === 'Stale roster' && document.querySelector('footer').textContent.includes('Fixture team')", in: offline)
        _ = try await offline.evaluateJavaScript("localStorage.removeItem('verifyOffline')")
        _ = try await cached.evaluateJavaScript("""
            window.fixtureTeam = 'Updated roster';
            window.rosterTime = new Date(synced + 3600000).toISOString();
            document.querySelector('[data-action=refresh-feed]').click();
            """)
        try await waitFor("document.querySelector('footer').textContent.includes('Updated roster')", in: cached)
        _ = try await cached.evaluateJavaScript("""
            window.fixtureTeam = 'Alternate roster';
            window.rosterTime = new Date(synced - 3600000).toISOString();
            document.querySelector('#feed-url').value = 'https://feed.test/alternate/';
            document.querySelector('[data-action=refresh-feed]').click();
            """)
        try await waitFor("document.querySelector('footer').textContent.includes('Alternate roster')", in: cached)

        if let site = ProcessInfo.processInfo.environment["COURTVIEW_TEST_SITE"], let siteURL = URL(string: site) {
            let browser = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
            browser.load(URLRequest(url: siteURL))
            try await waitFor("document.querySelector('#roster-status')?.textContent === 'Stale roster' && document.querySelector('footer').textContent.includes('Web test team')", in: browser)
            _ = try await browser.evaluateJavaScript("document.querySelector('[data-page=rankings]').click()")
            try await waitFor("document.querySelector('.list-table') && document.querySelector('#roster-status').textContent === 'Stale roster'", in: browser)
            _ = try await browser.callAsyncJavaScript("""
                const pair = await (await fetch('./snapshot.json')).json();
                const report = pair.season.scheduledLeague.report;
                const initial = Date.parse(report.at);
                Object.defineProperty(document, 'hidden', { value: false });
                window.refreshRoster = (hours, team) => {
                    report.at = new Date(initial + hours * 3600000).toISOString();
                    report.team = team;
                    window.fetch = async () => Response.json(pair);
                    document.dispatchEvent(new Event('visibilitychange'));
                };
                window.refreshRoster(-1, 'Delayed web roster');
                """, arguments: [:], in: nil, contentWorld: .page)
            try await waitFor("document.querySelector('#notice').textContent.includes('Refresh unavailable') && document.querySelector('footer').textContent.includes('Web test team')", in: browser)
            _ = try await browser.evaluateJavaScript("refreshRoster(1, 'Updated web roster')")
            try await waitFor("document.querySelector('footer').textContent.includes('Updated web roster')", in: browser)
        }
        if CommandLine.arguments.count > 2 {
            let season = try String(contentsOfFile: CommandLine.arguments[2], encoding: .utf8)
            _ = try await cached.callAsyncJavaScript("""
                window.expectedLeague = JSON.parse(season).scheduledLeague.report;
                const file = new DataTransfer();
                file.items.add(new File([season], 'season.json', {type:'application/json'}));
                const input = document.querySelector('#data-file');
                input.files = file.files;
                input.dispatchEvent(new Event('change', {bubbles:true}));
                """, arguments: ["season": season], in: nil, contentWorld: .page)
            try await waitFor("!document.querySelector('dialog').open && document.querySelector('footer').innerText.includes(expectedLeague.team)", in: cached)
            _ = try await cached.evaluateJavaScript("""
                const select = document.querySelector('#half-life');
                select.value = '30';
                select.dispatchEvent(new Event('change', {bubbles:true}));
                while (document.querySelector('[name=rank-category]:not(:checked)')) {
                    document.querySelector('[name=rank-category]:not(:checked)').click();
                }
                for (const mode of ['agents','trades']) {
                    document.querySelector('[name=move-mode][value='+mode+']').click();
                    const expected = expectedLeague.proposals[mode==='agents'?'freeAgents':'trades'];
                    if (+document.querySelector('.mode-count').textContent !== expected.length) throw Error('Scheduled move count');
                    if(expected.length && document.querySelector('.incoming strong').textContent !== expected[0].incoming)
                        throw Error('Top scheduled proposal');
                    if (expected.length) {
                        document.querySelector('.move button').click();
                        const detail = document.querySelector('.comparison-table + .move-detail');
                        const categories = detail?.querySelectorAll('.trade-odds:first-of-type tbody tr');
                        if (categories?.length !== 9 || !detail.innerText.includes('Your power rank') ||
                            !detail.innerText.includes(mode === 'agents' ? 'Add/drop impact' : 'Trade impact'))
                            throw Error('Scheduled proposal detail');
                        if (document.documentElement.scrollWidth > innerWidth) throw Error('Proposal exceeds viewport');
                        document.querySelector('nav > button').click();
                    }
                }
                document.querySelector('[data-page=projector]').click();
                if (!document.querySelector('main').innerText.includes('Forecast backtesting') || document.querySelector('iframe'))
                    throw Error('Expected in-app forecast and backtest');
                document.querySelector('[data-action=toggle-matchup]').click();
                document.querySelector('[data-action=toggle-matchup]').click();
                document.querySelector('[data-page=teams]').click();
                if (!document.querySelector('.standings-table .mine-row')) throw Error('Synced league standings');
                """)
            _ = try await cached.callAsyncJavaScript("""
                const snapshot = JSON.parse(season);
                const ownership = snapshot.scheduledLeague.ownership;
                const proposals = expectedLeague.proposals.freeAgents;
                const choices = snapshot.players.filter(p => p.games.length);
                const mine = choices.filter(p => ownership[p.id] === 'mine');
                const free = choices.filter(p => ownership[p.id] === 'free');
                const pick = (side, player) => {
                    document.querySelector('[data-pick='+side+']').click();
                    const button = [...document.querySelectorAll('[data-choice]')].find(b => b.dataset.choice === player.id);
                    if (!button) throw Error('Missing manual choice');
                    button.click();
                };
                document.querySelector('[data-page=compare]').click();
                const currentRight = document.querySelector('[data-pick=b] span').textContent;
                const incoming = free.find(p => p.name !== currentRight);
                const drop = mine.find(p => !proposals.some(m => m.outgoingId === p.id && m.incomingId === incoming?.id));
                if (incoming && drop) {
                    pick('a', incoming);
                    pick('b', drop);
                    const detail = document.querySelector('.move-detail');
                    const names = [...detail.querySelectorAll('p:first-of-type strong')].slice(0, 2).map(el => el.textContent);
                    if (names[0] !== drop.name || names[1] !== incoming.name || !detail.innerText.includes('Add/drop impact') ||
                        detail.querySelectorAll('table:first-of-type tbody tr').length !== 9)
                        throw Error('Manual unlisted pair, roster player on right');
                    const opponent = choices.find(p => ownership[p.id]?.startsWith('team-'));
                    if (opponent) {
                        pick('a', opponent);
                        if (!document.querySelector('.move-detail').innerText.includes('Trade impact'))
                            throw Error('Manual trade selection');
                    }
                    if (mine.length > 1) {
                        pick('a', mine.find(p => p.id !== drop.id));
                        if (document.querySelector('.move-detail')) throw Error('Stale move impact');
                    }
                }
                """, arguments: ["season": season], in: nil, contentWorld: .page)
        }
        print("Passed paired suggestions, offline screens, hosted refresh, roster freshness and cache reuse.")
    }
}
