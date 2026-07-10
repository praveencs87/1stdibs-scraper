import { Actor, log } from 'apify';
import { CheerioCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput() || {};
const { searchQueries = [], maxItems = 50, proxyConfig } = input;

const proxyConfiguration = await Actor.createProxyConfiguration(proxyConfig);

let itemCount = 0;

const crawler = new CheerioCrawler({
    proxyConfiguration,
    maxConcurrency: 3,
    requestHandler: async ({ request, $, enqueueLinks, log }) => {
        log.info(`Processing ${request.url}...`);

        if (request.label === 'SEARCH_PAGE' || !request.label) {
            const title = $('title').text();
            log.info('Page title: ' + title);
            
            // Wait, their search results might be rendered via React and present in __NEXT_DATA__ or similar script tag!
            const links = await enqueueLinks({
                selector: 'a[href*="/id-"]',
                label: 'DETAIL_PAGE',
                strategy: 'all'
            });
            log.info(`Enqueued ${links.processedRequests.length} products from search page`);
        } else if (request.label === 'DETAIL_PAGE') {
            if (itemCount >= maxItems) return;
            
            const title = $('h1').text().trim();
            const price = $('[data-tn="pdp-price"]').text().trim() || null;
            const creator = $('[data-tn="pdp-creator-link"]').text().trim() || null;
            let location = $('[data-tn="pdp-item-location"]').text().trim() || null;
            if (location) location = location.replace('Located in', '').trim();
            const description = $('[data-tn="pdp-description"]').text().trim() || null;

            if (title) {
                await Actor.pushData({
                    url: request.url,
                    title,
                    price,
                    creator,
                    location,
                    description
                });
                itemCount++;
                log.info(`Extracted data for: ${title}`);
            }
        }
    },
    failedRequestHandler: ({ request, log }) => {
        log.error(`Request ${request.url} failed too many times.`);
    },
});

const initialRequests = [];

if (searchQueries && searchQueries.length > 0) {
    for (const query of searchQueries) {
        initialRequests.push({
            url: `https://www.1stdibs.com/search/?q=${encodeURIComponent(query)}`,
            label: 'SEARCH_PAGE'
        });
    }
} else {
    initialRequests.push({
        url: 'https://www.1stdibs.com/furniture/',
        label: 'SEARCH_PAGE'
    });
}

await crawler.run(initialRequests);
await Actor.exit();
