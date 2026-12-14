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
                if (window.rosterTime) {
                    season.players = [...season.players, {id:'test-rookie', name:'Rookie <Six>', team:'', pos:'', games:[]}];
                    const [waiver, unknown] = season.players;
                    season.scheduledLeague = {
                        teams: {mine: 'Fixture team'}, ownership: {'test-rookie':'mine', [waiver.id]:'other', [unknown.id]:'other'},
                        waiverPlayerIds: [waiver.id],
                        report: {team: 'Fixture team', at: window.rosterTime, proposals: {}}
                    };
                }
                if (String(url) === 'https://feed.test/data/season.json') return Response.json(season);
                if (String(url) === 'https://feed.test/data/schedule.json')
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
        try await waitFor("[...document.querySelectorAll('.masthead nav button')].map(b=>b.getAttribute('aria-label')).join('|') === 'Moves|Compare Players|Player Rankings|Matchup Projector|Power Rankings' && document.querySelector('h1').textContent === 'Moves' && document.querySelector('[name=move-mode]:checked').value === 'agents'", in: web)
        for page in ["agents", "trades"] {
            _ = try await web.evaluateJavaScript("document.querySelector('[name=move-mode][value=\(page)]').click()")
            let result = try await web.evaluateJavaScript("""
                (() => {
                    document.querySelector('[data-action=more-moves]')?.click();
                    const move = document.querySelector('#move-list .move:last-child');
                    if (document.querySelector('h1').textContent !== 'Moves' ||
                        document.querySelector('[name=move-mode]:checked').value !== '\(page)' ||
                        document.querySelector('.portrait') ||
                        document.documentElement.scrollWidth > innerWidth) return false;
                    if (!courtviewResources.season.scheduledLeague &&
                        document.querySelector('.tool-title p')?.textContent !== 'Example league') return false;
                    if ('\(page)' === 'trades' &&
                        !document.querySelector('details.explain p')?.textContent.includes('availability-adjusted')) return false;
                    if (!move) return !!document.querySelector('.empty');
                    const players = [...move.querySelectorAll('.move-player strong')].map(el => el.textContent);
                    if (move.querySelector('summary') || !move.querySelector('button.move-grid')) return false;
                    const pair = move.querySelector('button');
                    window.reviewedMove = { outgoing:pair.dataset.outgoing, incoming:pair.dataset.compare };
                    move.querySelector('.incoming strong').click();
                    const detail = document.querySelector('.move-detail');
                    if (!detail || !detail.innerText.includes('You get') ||
                        !detail.querySelector('.category-strength caption').textContent.includes('category') ||
                        detail.querySelectorAll('.trade-odds tbody tr').length < 1 ||
                        !document.querySelector('.comparison-table + .move-detail')) return false;
                    return players.every((name, i) =>
                        name === document.querySelectorAll('.comparison-player button span')[i].textContent);
                })()
                """)
            guard result as? Bool == true else { throw CheckFailed(message: "Paired recommendation: \(page)") }
            _ = try await web.evaluateJavaScript("document.querySelector('[data-action=return-to-list]')?.click()")
            try await waitFor("document.querySelector('[name=move-mode]:checked').value === '\(page)'", in: web)
            try await waitFor("!document.querySelector('.move') || (document.activeElement.dataset.outgoing === reviewedMove.outgoing && document.activeElement.dataset.compare === reviewedMove.incoming)", in: web)
        }
        _ = try await web.evaluateJavaScript("window.scrollTo(0, document.body.scrollHeight)")
        try await waitFor("document.querySelector('nav').getBoundingClientRect().bottom === innerHeight && document.querySelector('footer').getBoundingClientRect().bottom <= document.querySelector('nav').getBoundingClientRect().top", in: web)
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
                    const title = current.getAttribute('aria-label');
                    return title === '\(title)' && document.querySelector('h1').textContent === title &&
                        (!!courtviewResources.season.scheduledLeague || document.querySelector('.tool-title p').textContent === 'Example league') &&
                        document.querySelector('main').getAttribute('aria-label') === title &&
                        document.title === title + ' · Courtview' &&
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
        web.setFrameSize(NSSize(width: 320, height: 800))
        _ = try await web.evaluateJavaScript("""
            document.querySelector('nav [data-page=teams]').click();
            const sort = document.querySelector('#team-sort');
            const category = sort.options[sort.options.length-1];
            sort.value = category.value;
            sort.dispatchEvent(new Event('change', {bubbles:true}));
            const standings = document.querySelector('.standings-table');
            const region = standings.parentElement;
            if (document.getElementById('team-sort').getBoundingClientRect().height < 44 ||
                standings.rows[0].cells[1].title !== category.textContent ||
                standings.rows[1].cells[1].getBoundingClientRect().right > innerWidth ||
                document.activeElement.id !== 'team-sort') throw Error('Sorted category outside phone view');
            region.scrollLeft = region.scrollWidth;
            if (Math.abs(standings.rows[1].cells[0].getBoundingClientRect().left - region.getBoundingClientRect().left) > 1)
                throw Error('Team label lost when scrolling across categories');
            """)
        _ = try await web.evaluateJavaScript("""
            document.querySelector('nav [data-page=rankings]').click();
            const rankedRows = () => [...document.querySelectorAll('.list-table tbody tr')];
            const setFilter = (id, value, event) => {
                const el = document.getElementById(id);
                el.value = value;
                el.dispatchEvent(new Event(event, {bubbles:true}));
            };
            const first = rankedRows()[0];
            const owner = first.cells[5].textContent;
            const mine = courtviewResources.season.scheduledLeague?.teams.mine ?? 'My roster';
            const group = owner === mine ? 'mine' : owner === 'Free agent' ? 'free' : 'opponents';
            for (const row of rankedRows()) {
                const rect = row.querySelector('button').getBoundingClientRect();
                if (rect.left < 0 || rect.right > innerWidth || rect.height < 44 ||
                    !row.innerText.includes(row.cells[5].textContent) ||
                    !row.innerText.includes(row.cells[2].textContent + ' games') ||
                    !row.innerText.includes('Est. availability ' + row.cells[4].textContent))
                    throw Error('Ranked player details or action missing at phone width');
            }
            if (document.querySelector('.list-table').getBoundingClientRect().right > innerWidth)
                throw Error('Rankings require horizontal scrolling');
            setFilter('roster-filter', group, 'change');
            const matched = rankedRows();
            if (!matched.length || matched[0].cells[0].textContent !== first.cells[0].textContent ||
                matched.some(row => {
                    const label = row.cells[5].textContent;
                    return group === 'opponents' ? [mine, 'Free agent'].includes(label) : label !== owner;
                })) throw Error('Ownership filter changed ranks or included the wrong roster');
            const sample = first.querySelector('.rank-name').textContent.replace(/^Compare /, '').trim();
            setFilter('list-search', sample, 'input');
            if (!rankedRows().length || rankedRows()[0].cells[0].textContent !== first.cells[0].textContent)
                throw Error('Combined player search');
            rankedRows()[0].querySelector('button').click();
            document.querySelector('nav [data-page=rankings]').click();
            if (document.querySelector('#roster-filter').value !== group ||
                document.querySelector('#list-search').value !== sample ||
                document.activeElement !== rankedRows()[0].querySelector('button')) throw Error('Return to filtered rankings');
            setFilter('list-search', 'no-such-ranked-player', 'input');
            if (rankedRows().length || document.querySelector('#rank-count').textContent !== '0 players')
                throw Error('Empty rankings search');
            document.querySelector('[data-action=clear-list]').click();
            if (document.activeElement.id !== 'list-search' || document.querySelector('#roster-filter').value !== 'all' ||
                document.querySelector('#list-search').value !== '') throw Error('Clear list filters');
            document.querySelector('[data-step="1"]')?.click();
            const rangeBeforeReview = document.querySelector('#rank-count').textContent;
            const reviewed = rankedRows().at(-1).querySelector('button').dataset.compare;
            rankedRows().at(-1).querySelector('button').click();
            history.back();
            """)
        try await waitFor("location.hash === '#rankings' && document.activeElement.dataset.compare === reviewed && document.querySelector('#rank-count').textContent === rangeBeforeReview", in: web)
        web.setFrameSize(NSSize(width: 390, height: 800))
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
        _ = try await cached.evaluateJavaScript("localStorage.setItem('verifyOffline', '1')")
        let offline = try await openApp()
        try await waitFor("feedRequests > 0 && document.querySelector('#roster-status')?.textContent === 'Stale roster' && document.querySelector('footer').textContent.includes('Fixture team')", in: offline)
        _ = try await offline.evaluateJavaScript("localStorage.removeItem('verifyOffline')")

        func checkRosterCoverage(in view: WKWebView, team: String) async throws {
            _ = try await view.callAsyncJavaScript("""
                document.querySelector('nav [data-page=teams]').click();
                document.querySelector('.roster-coverage summary').click();
                if (document.querySelector('.roster-coverage li').textContent !== 'Rookie <Six> · ' + team)
                    throw Error('Missing rostered player or team');
                document.querySelector('nav [data-page=compare]').click();
                document.querySelector('[data-pick=a]').click();
                const search = document.querySelector('#pick-search');
                search.value = 'Rookie';
                search.dispatchEvent(new Event('input', {bubbles: true}));
                const choices = document.querySelectorAll('[data-choice]');
                const rookie = choices[0];
                if (choices.length !== 1 || rookie.querySelector('b').textContent !== 'Rookie <Six>' ||
                    !rookie.textContent.includes('Your roster · No game logs') || !rookie.textContent.includes('Unranked'))
                    throw Error('Missing player, ownership or history label in search');
                rookie.click();
                const header = document.querySelector('[data-pick=a]');
                const rows = [...document.querySelectorAll('.comparison-table tbody tr')];
                if (header.querySelector('span').textContent !== 'Rookie <Six>' ||
                    header.querySelector('small').textContent !== 'Unranked · ' + team ||
                    !rows.length || !rows.every(row => row.cells[1].textContent === '—'))
                    throw Error('Incorrect comparison for a player without games');
                const [waiverId, unknownId] = globalThis.courtviewResources
                    ? courtviewResources.season.players.slice(0, 2).map(p => p.id) : ['1', '2'];
                document.querySelector('[data-pick=b]').click();
                const choice = id => [...document.querySelectorAll('[data-choice]')].find(el => el.dataset.choice === id);
                if (!choice(unknownId)?.textContent.includes('Availability unknown') || !choice(waiverId)?.textContent.includes('On waivers'))
                    throw Error('Incorrect player availability in the picker');
                choice(waiverId).click();
                if (!document.querySelector('[data-pick=b]').textContent.includes('On waivers') ||
                    !document.querySelector('.move-detail').textContent.includes('This player is on waivers.'))
                    throw Error('Missing waiver status in comparison');
                """, arguments: ["team": team], in: nil, contentWorld: .page)
        }
        try await checkRosterCoverage(in: offline, team: "Fixture team")
        if let site = ProcessInfo.processInfo.environment["COURTVIEW_TEST_SITE"], let siteURL = URL(string: site) {
            let browser = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
            browser.load(URLRequest(url: siteURL))
            try await waitFor("document.querySelector('#roster-status')?.textContent === 'Stale roster' && document.querySelector('footer').textContent.includes('Web test team')", in: browser)
            for (page, title) in screens {
                _ = try await browser.evaluateJavaScript("document.querySelector('nav [data-page=\(page)]').click()")
                try await waitFor("document.querySelector('h1').textContent === '\(title)' && document.querySelector('.tool-title p').textContent === 'Web test team · Stale roster'", in: browser)
                if page == "rankings" {
                    try await waitFor("!!document.querySelector('.list-table tbody [data-compare]')", in: browser)
                    _ = try await browser.evaluateJavaScript("""
                        for (const [id, label] of [['1','On waivers'], ['2','Availability unknown'], ['3','Free agent'], ['4','Visiting team']]) {
                            const row = document.querySelector('[data-compare="' + id + '"]')?.closest('tr');
                            if (!row || row.cells[5].textContent !== label || !row.innerText.includes(label))
                                throw Error('Incorrect ownership in rankings for ' + id);
                        }
                        const filter = document.querySelector('#roster-filter');
                        for (const [group, expected] of [['opponents','4'], ['free','3,5']]) {
                            filter.value = group;
                            filter.dispatchEvent(new Event('change', {bubbles: true}));
                            const ids = [...document.querySelectorAll('.list-table [data-compare]')].map(button => button.dataset.compare);
                            if (ids.sort().join(',') !== expected) throw Error('Incorrect ' + group + ' filter');
                        }
                        """)
                }
            }
            try await checkRosterCoverage(in: browser, team: "Web test team")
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
                        const categories = detail?.querySelectorAll('.category-strength tbody tr');
                        if (categories?.length !== 9 || !detail.innerText.includes('Your power rank') ||
                            !detail.innerText.includes(mode === 'agents' ? 'Add/drop impact' : 'Trade impact'))
                            throw Error('Scheduled proposal detail');
                        if (expectedLeague.comparisonSchedule && (!detail.innerText.includes('Current matchup win probability') ||
                            !detail.innerText.includes('Category improvement across the schedule')))
                            throw Error('Missing replacement projections');
                        const current = detail.querySelector('.current-projection tbody tr');
                        if (current) {
                            const f = expectedLeague.forecast;
                            const win = f.prediction.outcomes[f.home === expectedLeague.teamId ? 'a' : 'b'];
                            if (current.cells[0].textContent !== (100 * (win / f.prediction.trials)).toFixed(1) + '%')
                                throw Error('Comparison must start from the Matchup forecast');
                            if (expectedLeague.comparisonSchedule.effective > f.dates.end &&
                                current.cells[0].textContent !== current.cells[1].textContent)
                                throw Error('Move changed a locked matchup');
                        }
                        const categoryRows = detail.querySelectorAll('.schedule-projection tbody tr');
                        if (categoryRows.length && categoryRows.length !== expectedLeague.tradeContext.categories.length)
                            throw Error('Missing schedule categories');
                        if (document.documentElement.scrollWidth > innerWidth) throw Error('Proposal exceeds viewport');
                        document.querySelector('nav > button').click();
                    }
                }
                document.querySelector('[data-page=projector]').click();
                if (!document.querySelector('main').innerText.includes('Forecast backtesting') || document.querySelector('iframe'))
                    throw Error('Expected in-app forecast and backtest');
                document.querySelector('[data-matchup-view=custom]').click();
                if (!document.querySelector('[data-matchup-view=custom][aria-pressed=true]') ||
                    document.querySelector('.forecast-summary')) throw Error('Switch to custom matchup');
                document.querySelector('[data-matchup-view=league]').click();
                if (expectedLeague.forecast) {
                    const f = expectedLeague.forecast;
                    const win = f.prediction.outcomes[f.home === expectedLeague.teamId ? 'a' : 'b'];
                    if (document.querySelector('.forecast-odds .outcome-win dd').textContent !==
                        (100 * (win / f.prediction.trials)).toFixed(1) + '%') throw Error('Headline forecast perspective');
                }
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
                        detail.querySelectorAll('.category-strength tbody tr').length !== 9)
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
        print("Passed paired suggestions, ranked player browsing, offline screens, read-only rosters, import priority, hosted refresh, roster freshness, failure recovery and cache reuse.")
    }
}
