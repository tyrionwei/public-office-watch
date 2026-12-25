import { canonicalRaceId } from '../src/data/raceAliases.mjs';
import { handleParticipationRequest } from './participation.ts';
import { renderShareCardPng, shareCardForUrl, shareCardSvg } from './share-image.js';

const siteName = '公職資料觀測站';
const englishSiteName = 'Public Office Watch';
const defaultDescription = '查詢臺灣公職人物、政黨、選舉、候選人政見、政治獻金與公開資料來源。';
const canonicalSiteOrigin = 'https://pow4vote.org';
const contentSecurityPolicy = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; upgrade-insecure-requests";
const staticSitemapPaths = ['/', '/people', '/elections', '/elections/2026-results', '/elections/explore', '/pledges', '/legislative-work', '/justice', '/parties', '/updates', '/data-guidance', '/about', '/support'];
const dynamicSitemapGroups = ['people', 'parties', 'regions', 'elections', 'events', 'races'];
const internalDocumentPaths = new Set([
  '/internal/chat-admin',
  '/internal/review-queue',
  '/internal/update-admin',
  '/internal/feedback-admin',
]);
const emptySeoCatalog = { version: 1, generatedAt: null, pages: [], available: false };
const emptySeoManifest = { version: 3, generatedAt: null, groups: {}, available: false };

// Cache parsed public data only: no Request, Response, or cross-request I/O promise.
const seoAssetCaches = new WeakMap();
const seoRetryDelayMs = 1000;
async function loadSeoAsset(env, origin, path, normalize, unavailable) {
  let cache = seoAssetCaches.get(env.ASSETS);
  if (!cache) { cache = new Map(); seoAssetCaches.set(env.ASSETS, cache); }
  const key = new URL(path, origin).toString();
  const previous = cache.get(key);
  if (previous && (previous.value.available || Date.now() < previous.retryAt)) return previous.value;
  try {
    const response = await env.ASSETS.fetch(new Request(key));
    if (!response.ok) throw new Error('SEO asset unavailable');
    const value = normalize(await response.json());
    if (!value.available) throw new Error('Invalid SEO asset');
    cache.set(key, { value });
    if (cache.size > 128) cache.delete(cache.keys().next().value);
    return value;
  } catch {
    if (cache.get(key) === previous) {
      cache.set(key, { value: unavailable, retryAt: Date.now() + seoRetryDelayMs });
      if (cache.size > 128) cache.delete(cache.keys().next().value);
    }
    return unavailable;
  }
}

function addSecurityHeaders(response, pathname = '') {
  const headers = new Headers(response.headers);
  headers.set('content-security-policy', contentSecurityPolicy);
  headers.set('permissions-policy', 'camera=(), geolocation=(self), microphone=(), payment=(), usb=()');
  headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  headers.set('strict-transport-security', 'max-age=31536000');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('x-frame-options', 'DENY');
  headers.set('x-permitted-cross-domain-policies', 'none');
  if (pathname.startsWith('/internal/')) {
    headers.set('cache-control', 'no-store');
    headers.set('x-robots-tag', 'noindex, nofollow');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isDocumentRoute(request) {
  if (!['GET', 'HEAD'].includes(request.method) || !request.headers.get('accept')?.includes('text/html')) {
    return false;
  }

  const pathSegment = new URL(request.url).pathname.split('/').at(-1) ?? '';
  return !pathSegment.includes('.');
}

function normalizeCatalog(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.pages)) return emptySeoCatalog;

  const valid = value.pages.every((page) => (
    page
    && typeof page.path === 'string'
    && page.path.startsWith('/')
    && typeof page.title === 'string'
    && typeof page.description === 'string'
    && dynamicSitemapGroups.includes(page.group)
  ));
  if (!valid || new Set(value.pages.map(page => page.path)).size !== value.pages.length) return emptySeoCatalog;
  const pages = value.pages;

  return {
    version: 1,
    available: true,
    generatedAt: typeof value.generatedAt === 'string' ? value.generatedAt : null,
    pages,
    pageByPath: new Map(pages.map((page) => [page.path, page])),
  };
}

async function loadSeoCatalog(env, origin) {
  return loadSeoAsset(env, origin, '/seo-catalog.json', value => {
    if (!value || value.version !== 3 || !value.groups || typeof value.groups !== 'object') return emptySeoManifest;
    const groups = {};
    const seenPaths = new Set();
    for (const group of dynamicSitemapGroups) {
      const item = value.groups[group];
      if (!item || !Array.isArray(item.paths) || item.paths.length === 0
        || !item.paths.every(path => typeof path === 'string' && /^\/seo-catalog\/[A-Za-z0-9._-]+\.json$/.test(path))) return emptySeoManifest;
      for (const path of item.paths) {
        if (seenPaths.has(path)) return emptySeoManifest;
        seenPaths.add(path);
      }
      groups[group] = item;
    }
    return { version: 3, available: true, generatedAt: typeof value.generatedAt === 'string' ? value.generatedAt : null, groups };
  }, emptySeoManifest);
}

function catalogShardIndex(path, shardCount) {
  let hash = 2166136261;
  for (let index = 0; index < path.length; index += 1) {
    hash ^= path.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % shardCount;
}

async function loadSeoCatalogGroup(env, origin, group, pathname = null) {
  if (!group || !dynamicSitemapGroups.includes(group)) return emptySeoCatalog;
  const manifest = await loadSeoCatalog(env, origin);
  const entry = manifest.groups[group];
  if (!entry) return emptySeoCatalog;

  const paths = pathname
    ? [entry.paths[catalogShardIndex(pathname, entry.paths.length)]]
    : entry.paths;
  const catalogs = await Promise.all(paths.map(path => loadSeoAsset(env, origin, path, value => {
    const catalog = normalizeCatalog(value);
    return catalog.pages.every(page => page.group === group) ? catalog : emptySeoCatalog;
  }, emptySeoCatalog)));
  if (catalogs.some(catalog => !catalog.available)) return emptySeoCatalog;

  return normalizeCatalog({
    version: 1,
    generatedAt: manifest.generatedAt,
    pages: catalogs.flatMap((catalog) => catalog.pages),
  });
}

function catalogGroupForPathname(pathname) {
  if (staticSitemapPaths.includes(pathname)) return null;
  if (/^\/people\/[^/]+$/.test(pathname)) return 'people';
  if (/^\/parties\/[^/]+$/.test(pathname)) return 'parties';
  if (/^\/regions\/[^/]+$/.test(pathname)) return 'regions';
  if (/^\/elections\/races\/[^/]+$/.test(pathname)) return 'races';
  if (/^\/elections\/events\/[^/]+$/.test(pathname)) return 'events';
  if (/^\/elections\/[^/]+$/.test(pathname)) return 'elections';
  return null;
}

function getCatalogPage(pathname, catalog) {
  if (catalog?.pageByPath instanceof Map) return catalog.pageByPath.get(pathname) ?? null;
  return catalog?.pages?.find((page) => page.path === pathname) ?? null;
}

function hasPublicAssetDisclosures(html) {
  return /<meta name="pow-public-asset-disclosures" content="2026"\s*\/?\s*>/.test(html);
}

function documentMetadata(pathname, catalog = emptySeoCatalog, publicAssetDisclosures = false) {
  if (pathname === '/asset-disclosures' && publicAssetDisclosures) {
    return { title: '候選人財產申報', description: '按選舉年份與縣市瀏覽候選人財產申報摘要、官方原件及來源說明。' };
  }
  if (pathname.startsWith('/internal/')) {
    return { title: '內部管理', description: '本站內部管理頁面。', noIndex: true };
  }

  const staticMetadata = {
    '/': { title: siteName, description: defaultDescription, home: true },
    '/people': { title: '人物', description: '瀏覽臺灣公職人物的經歷、黨籍、參選紀錄、政見與公開資料來源。' },
    '/elections/explore': { title: '我的選區', description: '查看臺灣選區、選務與投票資訊。' },
    '/pledges': { title: '政見追蹤', description: '依姓名、選區與政見文字比較公報原文及官方資料來源。' },
    '/legislative-work': { title: '公職工作紀錄', description: '查看立委任內出席、記名表決與質詢紀錄及官方來源。' },
    '/justice': { title: '司法紀錄', description: '查詢本站已審核公開的法院來源與案件程序。' },
    '/elections/2026-results': { title: '2026 正式當選與公報政見', description: '查閱 2026 地方選舉正式當選名單與官方公報。' },
    '/elections': { title: '選舉', description: '瀏覽臺灣歷屆選舉、選區、候選人、當選結果與政見比較。' },
    '/parties': { title: '政黨與政治獻金', description: '比較臺灣政黨、現任人員、候選人、政治獻金與公開資料統計。' },
    '/updates': { title: '公開更新動態', description: '查看公職資料觀測站最近已審核並公開的資料新增、修正與功能更新。' },
    '/data-guidance': { title: '資料說明', description: '了解公職資料觀測站如何蒐集、審核、引用與呈現公開資料。' },
    '/about': { title: '關於本站', description: '認識公職資料觀測站的目標、資料原則與開源開發方式。' },
    '/support': { title: '支持本站', description: '自願支持公職資料觀測站的主機、公開資料維護與持續開發成本。' },
  };
  if (Object.hasOwn(staticMetadata, pathname)) return staticMetadata[pathname];

  const catalogPage = getCatalogPage(pathname, catalog);
  if (catalogPage) {
    return {
      title: catalogPage.title,
      description: catalogPage.description,
      type: catalogPage.structuredData?.['@type'] === 'Person' ? 'profile' : 'website',
      structuredData: catalogPage.structuredData,
      summary: catalogPage.summary,
    };
  }

  const hasCatalog = catalog.available !== false && Array.isArray(catalog.pages);

  if (/^\/people\/[^/]+$/.test(pathname)) {
    return { title: '人物資料', description: '查看公職人物的經歷、黨籍、參選紀錄、政見與公開資料來源。', noIndex: hasCatalog };
  }
  if (/^\/parties\/[^/]+$/.test(pathname)) {
    return { title: '政黨資料', description: '查看政黨現任人員、候選人、政治獻金與公開資料統計。', noIndex: hasCatalog };
  }
  if (/^\/regions\/[^/]+$/.test(pathname)) {
    return { title: '區域資料', description: '查看各地公職人員、選舉、候選人與地方議題資料。', noIndex: hasCatalog };
  }
  if (/^\/elections\/races\/[^/]+$/.test(pathname)) {
    return { title: '選區與候選人', description: '查看選區候選人、政黨、得票結果與政見比較。', noIndex: hasCatalog };
  }
  if (/^\/elections\/events\/[^/]+$/.test(pathname)) {
    return { title: '選舉事件', description: '查看選舉事件、選區、候選人、政黨表現與公開資料。', noIndex: hasCatalog };
  }
  if (/^\/elections\/[^/]+$/.test(pathname)) {
    return { title: '選舉資料', description: '查看候選人、選區、得票結果與公開選舉資料來源。', noIndex: hasCatalog };
  }

  return {
    title: '找不到頁面',
    description: '找不到指定的公開頁面。',
    noIndex: true,
  };
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeXml(value) {
  return escapeAttribute(value).replaceAll("'", '&apos;');
}

function stripManagedMetadata(html) {
  const managedMeta = /<meta\s+(?=[^>]*(?:name|property)=["'](?:description|robots|og:type|og:site_name|og:locale|og:title|og:description|og:url|og:image|og:image:alt|twitter:card|twitter:title|twitter:description|twitter:image)["'])[^>]*>\s*/gi;
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(managedMeta, '')
    .replace(/<link\s+(?=[^>]*rel=["']canonical["'])[^>]*>\s*/gi, '')
    .replace(/<script\s+id=["']public-office-watch-server-structured-data["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

function documentResponseStatus(pathname, catalog = emptySeoCatalog, publicAssetDisclosures = false) {
  if (pathname === '/asset-disclosures') return publicAssetDisclosures ? 200 : 404;
  if (staticSitemapPaths.includes(pathname) || internalDocumentPaths.has(pathname)) return 200;
  const group = catalogGroupForPathname(pathname);
  if (!group) return 404;
  const hasCatalog = catalog.available !== false && Array.isArray(catalog.pages);
  if (!hasCatalog) return 503;
  return getCatalogPage(pathname, catalog) ? 200 : 404;
}

function isSafeShareIdentifier(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 128
    && /^[A-Za-z0-9._-]+$/.test(value);
}

function dynamicShareImagePath(params, catalog) {
  if (catalog?.generatedAt) params.set('v', catalog.generatedAt);
  const imagePath = `/og/share.png?${params}`;
  return shareCardForUrl(new URL(imagePath, canonicalSiteOrigin), catalog) ? imagePath : null;
}

function documentShareContext(url, pathname, metadata, catalog) {
  const defaultContext = {
    metadata,
    canonicalPath: pathname,
    imagePath: '/og.png',
    imageAlt: `${siteName}｜${englishSiteName}`,
  };
  const policy = url.searchParams.get('policy');
  if (/^\/people\/[^/]+$/.test(pathname) && policy) {
    const parts = policy.split(':');
    if (parts.length === 2 && parts.every(isSafeShareIdentifier)) {
      const canonicalParams = new URLSearchParams({ policy });
      const imagePath = dynamicShareImagePath(
        new URLSearchParams({ path: pathname, policy }),
        catalog,
      );
      if (!imagePath) return defaultContext;
      return {
        metadata: {
          ...metadata,
          title: `${metadata.title}的政見`,
          description: `查看${metadata.title}的這項政見、資料來源與履行情況。`,
        },
        canonicalPath: `${pathname}?${canonicalParams}`,
        imagePath,
        imageAlt: `政見分享｜${siteName}`,
      };
    }
  }

  const comparison = url.searchParams.get('compare');
  if (/^\/elections\/races\/[^/]+$/.test(pathname) && comparison) {
    const personIds = Array.from(new Set(comparison.split(',').filter(isSafeShareIdentifier)));
    if (personIds.length >= 2 && personIds.length <= 4) {
      const normalizedComparison = personIds.join(',');
      const canonicalParams = new URLSearchParams({ compare: normalizedComparison });
      const imagePath = dynamicShareImagePath(
        new URLSearchParams({ path: pathname, compare: normalizedComparison }),
        catalog,
      );
      if (!imagePath) return defaultContext;
      return {
        metadata: {
          ...metadata,
          title: `${metadata.title}候選人比較`,
          description: `比較${metadata.title}候選人的經歷、政見與公開資料。`,
        },
        canonicalPath: `${pathname}?${canonicalParams}`,
        imagePath,
        imageAlt: `候選人比較｜${siteName}`,
      };
    }
  }

  return defaultContext;
}

function renderPublicSummary(summary) {
  if (!Array.isArray(summary)) return '';
  const rows = summary.slice(0, 16).filter(row => row && typeof row.text === 'string');
  return rows.length ? '<section aria-label="公開資料摘要"><ul>' + rows.map(row => {
    const text = escapeAttribute(row.text);
    const href = typeof row.href === 'string' && /^\/(?:people|elections)(?:\/[a-zA-Z0-9_%-]+)*$/.test(row.href) ? row.href : null;
    return '<li>' + (href ? `<a href="${escapeAttribute(href)}">${text}</a>` : text) + '</li>';
  }).join('') + '</ul></section>' : '';
}

function injectDocumentMetadata(html, requestUrl, catalog = emptySeoCatalog, siteOrigin = canonicalSiteOrigin) {
  const url = new URL(requestUrl);
  const pathname = url.pathname.replace(/\/$/, '') || '/';
  const baseMetadata = documentMetadata(pathname, catalog, hasPublicAssetDisclosures(html));
  const shareContext = documentShareContext(url, pathname, baseMetadata, catalog);
  const metadata = shareContext.metadata;
  const canonicalUrl = new URL(shareContext.canonicalPath, siteOrigin).toString();
  const imageUrl = new URL(shareContext.imagePath, siteOrigin).toString();
  const fullTitle = metadata.home
    ? `${siteName}｜${englishSiteName}`
    : `${metadata.title}｜${siteName}`;
  const robots = metadata.noIndex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large';
  const structuredData = JSON.stringify({
    ...(metadata.structuredData ?? {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: siteName,
      alternateName: englishSiteName,
    }),
    url: metadata.home ? new URL('/', siteOrigin).toString() : canonicalUrl,
  }).replaceAll('<', '\\u003c');
  const tags = `
    <title>${escapeAttribute(fullTitle)}</title>
    <meta name="description" content="${escapeAttribute(metadata.description)}" />
    <meta name="robots" content="${robots}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:type" content="${metadata.type ?? 'website'}" />
    <meta property="og:site_name" content="${siteName}" />
    <meta property="og:locale" content="zh_TW" />
    <meta property="og:title" content="${escapeAttribute(fullTitle)}" />
    <meta property="og:description" content="${escapeAttribute(metadata.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(imageUrl)}" />
    <meta property="og:image:alt" content="${escapeAttribute(shareContext.imageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(fullTitle)}" />
    <meta name="twitter:description" content="${escapeAttribute(metadata.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(imageUrl)}" />
    <script id="public-office-watch-server-structured-data" type="application/ld+json">${structuredData}</script>`;

  const fallback = '<main data-server-rendered-fallback="true">'
    + `<p>${escapeAttribute(siteName)}</p>`
    + `<h1>${escapeAttribute(metadata.title)}</h1>`
    + `<p>${escapeAttribute(metadata.description)}</p>`
    + renderPublicSummary(metadata.summary)
    + '</main>';

  return stripManagedMetadata(html)
    .replace('</head>', `${tags}\n  </head>`)
    .replace(/<div id=["']root["']>\s*<\/div>/i, `<div id="root">${fallback}</div>`);
}

function sitemapXml(origin, entries = staticSitemapPaths) {
  const urls = entries.map((entry) => (typeof entry === 'string' ? { path: entry } : entry));
  const body = urls
    .map((entry) => {
      const location = escapeXml(new URL(entry.path, origin).toString());
      const lastModified = entry.lastModified ? `<lastmod>${escapeXml(entry.lastModified)}</lastmod>` : '';
      return `  <url><loc>${location}</loc>${lastModified}</url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

function sitemapEntries(catalog, group) {
  if (group === 'static') return staticSitemapPaths;
  return catalog.pages
    .filter((page) => page.group === group && page.sitemapEligible !== false)
    .map((page) => ({ path: page.path, lastModified: page.lastModified }));
}

function sitemapIndexXml(origin, catalog = emptySeoCatalog) {
  const availableGroups = catalog.version === 3
    ? dynamicSitemapGroups.filter((group) => catalog.groups?.[group])
    : dynamicSitemapGroups.filter((group) => catalog.pages.some((page) => page.group === group));
  const groups = ['static', ...availableGroups];
  const entries = groups
    .map((group) => `  <sitemap><loc>${escapeXml(new URL(`/sitemaps/${group}.xml`, origin).toString())}</loc></sitemap>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</sitemapindex>\n`;
}

function robotsText(origin) {
  return `User-agent: *\nAllow: /\nDisallow: /internal/\nSitemap: ${new URL('/sitemap.xml', origin)}\n`;
}

function unavailableResponse(request, pathname = '') {
  return addSecurityHeaders(new Response(request.method === 'HEAD' ? null : 'Public page data temporarily unavailable. Please try again.', {
    status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '1', 'x-robots-tag': 'noindex, nofollow' },
  }), pathname);
}

function textResponse(body, contentType) {
  return addSecurityHeaders(new Response(body, {
    headers: {
      'content-type': contentType,
      'cache-control': 'public, max-age=3600',
    },
  }));
}

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isGetOrHead = request.method === 'GET' || request.method === 'HEAD';
    const responseBody = (body) => (request.method === 'HEAD' ? null : body);

    // Full-local research endpoints must never reach hosted assets or data services.
    if (/^\/internal\/data-progress(?:\/|$)/.test(url.pathname)
      || /^\/internal-api(?:\/|$)/.test(url.pathname)) {
      return addSecurityHeaders(new Response(responseBody('Not found'), {
        status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      }), url.pathname);
    }

    if (url.pathname.startsWith('/api/participation/')) {
      return addSecurityHeaders(await handleParticipationRequest(request, env), url.pathname);
    }

    if (isGetOrHead) {
      const raceId = /^\/elections\/races\/([^/]+)\/?$/.exec(url.pathname)?.[1];
      const id = raceId ? canonicalRaceId(raceId) : null;
      if (id && id !== raceId) {
        url.pathname = '/elections/races/' + id;
        return new Response(null, { status: 308, headers: { Location: url.pathname + url.search, 'Cache-Control': 'public, max-age=300' } });
      }
    }

    if (isGetOrHead && url.pathname === '/og/share.png') {
      const targetPath = url.searchParams.get('path') ?? '';
      const group = catalogGroupForPathname(targetPath);
      if (!['people', 'races'].includes(group)) {
        return addSecurityHeaders(new Response('Not found', { status: 404 }), url.pathname);
      }
      const catalog = await loadSeoCatalogGroup(env, url.origin, group, targetPath);
      if (!catalog.available) return unavailableResponse(request, url.pathname);
      const card = shareCardForUrl(url, catalog);
      if (!card) {
        return addSecurityHeaders(new Response('Not found', { status: 404 }), url.pathname);
      }
      const headers = {
        'cache-control': 'public, max-age=31536000, immutable',
        'content-type': 'image/png',
      };
      if (request.method === 'HEAD') {
        return addSecurityHeaders(new Response(null, { headers }), url.pathname);
      }

      const cache = globalThis.caches?.default;
      const cachedResponse = cache ? await cache.match(request) : null;
      if (cachedResponse) return addSecurityHeaders(cachedResponse, url.pathname);

      try {
        const png = await renderShareCardPng(card, env, url.origin);
        const response = addSecurityHeaders(new Response(png, { headers }), url.pathname);
        if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(request, response.clone()));
        return response;
      } catch {
        return addSecurityHeaders(new Response('Preview image unavailable', { status: 500 }), url.pathname);
      }
    }

    if (isGetOrHead && url.pathname === '/robots.txt') {
      return textResponse(responseBody(robotsText(canonicalSiteOrigin)), 'text/plain; charset=utf-8');
    }
    if (isGetOrHead && url.pathname === '/sitemap.xml') {
      const manifest = await loadSeoCatalog(env, url.origin);
      if (!manifest.available) return unavailableResponse(request, url.pathname);
      return textResponse(responseBody(sitemapIndexXml(canonicalSiteOrigin, manifest)), 'application/xml; charset=utf-8');
    }
    const sitemapMatch = url.pathname.match(/^\/sitemaps\/([a-z]+)\.xml$/);
    if (isGetOrHead && sitemapMatch) {
      const group = sitemapMatch[1];
      if (group !== 'static' && !dynamicSitemapGroups.includes(group)) {
        return addSecurityHeaders(new Response('Not found', { status: 404 }));
      }
      const catalog = group === 'static'
        ? emptySeoCatalog
        : await loadSeoCatalogGroup(env, url.origin, group);
      if (group !== 'static' && !catalog.available) return unavailableResponse(request, url.pathname);
      return textResponse(responseBody(sitemapXml(canonicalSiteOrigin, sitemapEntries(catalog, group))), 'application/xml; charset=utf-8');
    }
    if (isDocumentRoute(request)) {
      const pathname = url.pathname.replace(/\/$/, '') || '/';
      const group = catalogGroupForPathname(pathname);
      const rootHeaders = new Headers(request.headers);
      for (const name of ['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'range', 'if-range']) rootHeaders.delete(name);
      const [indexResponse, catalog] = await Promise.all([
        env.ASSETS.fetch(new Request(new URL('/', request.url), { method: 'GET', headers: rootHeaders })),
        loadSeoCatalogGroup(env, url.origin, group, pathname),
      ]);
      if (indexResponse.status !== 200) {
        if (indexResponse.status < 300 || indexResponse.status === 304) return unavailableResponse(request, pathname);
        const headers = new Headers(indexResponse.headers);
        headers.set('cache-control', 'no-store');
        return addSecurityHeaders(new Response(responseBody(indexResponse.body), { status: indexResponse.status, headers }), pathname);
      }
      if (group && !catalog.available) return unavailableResponse(request, pathname);
      const sourceHtml = await indexResponse.text();
      if (!sourceHtml.includes('</head>')) return unavailableResponse(request, pathname);
      const html = injectDocumentMetadata(sourceHtml, request.url, catalog, canonicalSiteOrigin);
      const headers = new Headers(indexResponse.headers);
      for (const name of ['etag', 'last-modified', 'content-length', 'content-range', 'content-encoding', 'content-md5', 'digest']) headers.delete(name);
      headers.set('content-type', 'text/html; charset=utf-8');
      return addSecurityHeaders(new Response(responseBody(html), {
        status: documentResponseStatus(pathname, catalog, hasPublicAssetDisclosures(sourceHtml)), headers,
      }), pathname);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return addSecurityHeaders(assetResponse, url.pathname);
  },
};

export default worker;
export {
  addSecurityHeaders,
  documentMetadata,
  documentResponseStatus,
  injectDocumentMetadata,
  robotsText,
  shareCardForUrl,
  shareCardSvg,
  sitemapIndexXml,
  sitemapXml,
};
