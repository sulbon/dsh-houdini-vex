// Browser half of the offline Houdini VEX reference.
// A sidebar page with a search box, category filter, result list and a detail
// reader for one function. All data comes from the host half's JSON routes.
window.__ModuleLoader__.load({
  id: 'dsh-houdini-vex',
  factory: require => {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-houdini-vex';
    const PANEL = 'houdini-vex';
    const API = '/houdini-vex/api';
    const PAGE_LIMIT = 80;
    const DETAIL_CACHE = new Map();
    let indexPromise;

    const CATEGORY_EN = {
      'Attributes and Intrinsics': 'Attributes & Intrinsics',
      'Half-edges': 'Half-edges',
      'Noise and Randomness': 'Noise & Randomness',
      'Point Clouds': 'Point Clouds',
      'Subdivision Surfaces': 'Subdivision Surfaces',
      'Transforms and Space': 'Transforms & Space',
    };

    function fetchIndex() {
      if (!indexPromise) {
        indexPromise = fetch(API + '/index', { headers: { accept: 'application/json' } })
          .then(response => {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
          })
          .catch(error => {
            indexPromise = undefined;
            throw error;
          });
      }
      return indexPromise;
    }

    function fetchFunction(id) {
      if (DETAIL_CACHE.has(id)) return Promise.resolve(DETAIL_CACHE.get(id));
      return fetch(API + '/function?id=' + encodeURIComponent(id), {
        headers: { accept: 'application/json' },
      }).then(response => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json().then(data => {
          DETAIL_CACHE.set(id, data);
          return data;
        });
      });
    }

    function normalize(value) {
      return String(value || '').toLowerCase().normalize('NFKC');
    }

    function formatDate(value) {
      if (!value) return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' +
        String(date.getDate()).padStart(2, '0');
    }

    function categoryLabel(item) {
      return item.category_zh || CATEGORY_EN[item.category] || item.category || '其他';
    }

    const KEYWORDS = new Set(('if else for while do return break continue function struct ' +
      'vector matrix float int string void export const class typedef enum switch case default ' +
      'new delete true false null').split(' '));
    const TYPES = new Set(('float int vector vector2 vector4 matrix matrix2 matrix3 string dict ' +
      'int64 uint void').split(' '));

    function highlight(code) {
      const nodes = [];
      const pattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*")|(@[A-Za-z_]\w*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g;
      let cursor = 0;
      let key = 0;
      let match;
      while ((match = pattern.exec(code)) !== null) {
        if (match.index > cursor) nodes.push(code.slice(cursor, match.index));
        const text = match[0];
        let kind = '';
        if (match[1]) kind = 'cm';
        else if (match[2]) kind = 'st';
        else if (match[3]) kind = 'at';
        else if (match[4]) kind = 'nu';
        else if (KEYWORDS.has(text)) kind = 'kw';
        else if (TYPES.has(text)) kind = 'ty';
        else if (code[pattern.lastIndex] === '(') kind = 'fn';
        if (kind) nodes.push(h('span', { key: key++, className: 'hv-' + kind }, text));
        else nodes.push(text);
        cursor = pattern.lastIndex;
      }
      if (cursor < code.length) nodes.push(code.slice(cursor));
      return nodes;
    }

    function CodeBlock({ code, onCopy, copied, label }) {
      const content = React.useMemo(() => highlight(code), [code]);
      return h('div', { className: 'hv-code' },
        h('button', {
          type: 'button',
          className: 'hv-copy hv-copy-code',
          onClick: () => onCopy(code, label),
          title: '复制代码',
        }, copied ? '已复制' : '复制'),
        h('pre', null, h('code', null, content)));
    }

    function CopyButton({ text, onCopy, copied, label, className }) {
      return h('button', {
        type: 'button',
        className: 'hv-copy ' + (className || ''),
        onClick: () => onCopy(text, label),
        title: '复制',
      }, copied ? '已复制' : '复制');
    }

    function SearchIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' },
      h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'm20 20-3.5-3.5' }));
    }

    function Logo() {
      return h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true },
      h('path', { d: 'M8.5 5 5 12l3.5 7M15.5 5 19 12l-3.5 7' }),
      h('circle', { cx: 12, cy: 12, r: 1.35, fill: 'currentColor', stroke: 'none' }));
    }

    function Skeleton() {
      return h('div', { className: 'hv-skeleton-wrap' },
        h('div', { className: 'hv-skeleton hv-skeleton-title' }),
        h('div', { className: 'hv-skeleton hv-skeleton-line' }),
        h('div', { className: 'hv-skeleton hv-skeleton-line short' }),
        h('div', { className: 'hv-skeleton hv-skeleton-block' }),
        h('div', { className: 'hv-skeleton hv-skeleton-block' }));
    }

    function Welcome({ items, onPick }) {
      const wanted = ['chramp', 'nearpoint', 'pcopen', 'setpointattrib',
        'volumesample', 'maketransform', 'fit', 'rand'];
      const picks = wanted
        .map(name => items.find(item => item.name === name))
        .filter(Boolean)
        .slice(0, 8);
      return h('div', { className: 'hv-welcome' },
        h('div', { className: 'hv-welcome-mark' }, h(Logo)),
        h('h2', null, '查一个 VEX 函数'),
        h('p', null, '输入函数名、分类、中文或英文功能描述都可以。数据全部保存在本地，断网也能用。'),
        picks.length ? h('div', { className: 'hv-quick' },
          h('span', { className: 'hv-quick-label' }, '常用'),
          picks.map(item => h('button', {
            key: item.id,
            type: 'button',
            className: 'hv-chip',
            onClick: () => onPick(item),
          }, item.name))) : null,
        h('div', { className: 'hv-kbd-hint' },
          h('kbd', null, '/'), ' 聚焦搜索',
          h('span', { className: 'hv-dot' }),
          h('kbd', null, '↑'), h('kbd', null, '↓'), ' 选择',
          h('span', { className: 'hv-dot' }),
          h('kbd', null, 'Enter'), ' 查看详情',
          h('span', { className: 'hv-dot' }),
          h('kbd', null, 'Esc'), ' 返回'));
    }

    function FunctionDetail({ fn, showEnglish, onRelated, onCopy, copied, onBack }) {
      const summaryZh = fn.summary?.zh || '';
      const summaryEn = fn.summary?.en || '';
      const description = Array.isArray(fn.description) ? fn.description : [];
      const args = Array.isArray(fn.arguments) ? fn.arguments : [];
      const examples = Array.isArray(fn.examples) ? fn.examples : [];
      const related = Array.isArray(fn.related) ? fn.related : [];
      const signatures = Array.isArray(fn.signatures) ? fn.signatures : [];
      const returnsText = fn.returns?.zh || fn.returns?.en || '';

      return h('div', { className: 'hv-detail-inner' },
        h('div', { className: 'hv-detail-top' },
          h('button', { type: 'button', className: 'hv-back', onClick: onBack }, '← 返回列表'),
          h('span', { className: 'hv-cat-pill' }, categoryLabel(fn)),
          h('span', { className: 'hv-flex' }),
          fn.url ? h('a', { className: 'hv-source', href: fn.url, target: '_blank', rel: 'noreferrer' },
            '官方文档 ↗') : null),

        h('h2', { className: 'hv-fn-name' }, fn.name),
        summaryZh || summaryEn
          ? h('p', { className: 'hv-fn-summary' }, summaryZh || summaryEn)
          : null,
        showEnglish && summaryEn && summaryEn !== summaryZh
          ? h('p', { className: 'hv-en hv-fn-summary-en' }, summaryEn)
          : null,

        signatures.length ? h('div', { className: 'hv-sigs' },
          signatures.map((signature, index) => h('div', { className: 'hv-sig', key: index },
            h('code', null, signature),
            h(CopyButton, {
              text: signature,
              onCopy,
              copied: copied === 'sig-' + index,
              label: 'sig-' + index,
            })))) : null,

        description.length ? h('section', { className: 'hv-section' },
          h('h3', null, '说明'),
          description.map((paragraph, index) => {
            const zh = paragraph?.zh || '';
            const en = paragraph?.en || '';
            if (!zh && !en) return null;
            return h('div', { className: 'hv-para', key: index },
              h('p', null, zh || en),
              showEnglish && en && en !== zh ? h('p', { className: 'hv-en' }, en) : null);
          })) : null,

        args.length ? h('section', { className: 'hv-section' },
          h('h3', null, '参数'),
          h('div', { className: 'hv-args' },
            args.map((arg, index) => h('div', { className: 'hv-arg', key: index },
              h('div', { className: 'hv-arg-name' }, h('code', null, arg.name || '—')),
              h('div', { className: 'hv-arg-body' },
                h('p', null, arg.zh || arg.en || ''),
                showEnglish && arg.en && arg.en !== arg.zh
                  ? h('p', { className: 'hv-en' }, arg.en) : null))))) : null,

        returnsText ? h('section', { className: 'hv-section' },
          h('h3', null, '返回值'),
          h('p', { className: 'hv-return' }, returnsText),
          showEnglish && fn.returns?.en && fn.returns.en !== returnsText
            ? h('p', { className: 'hv-en' }, fn.returns.en) : null) : null,

        examples.length ? h('section', { className: 'hv-section' },
          h('h3', null, '示例'),
          examples.map((example, index) => {
            const title = example.title?.zh || example.title?.en || '示例';
            const noteZh = example.note?.zh || '';
            const noteEn = example.note?.en || '';
            const official = example.source === 'official';
            const key = 'ex-' + index;
            return h('div', { className: 'hv-example', key },
              h('div', { className: 'hv-example-head' },
                h('span', { className: 'hv-example-title' }, title),
                h('span', { className: 'hv-badge ' + (official ? 'hv-badge-off' : 'hv-badge-ai') },
                  official ? '官方示例' : 'AI 生成')),
              h(CodeBlock, {
                code: example.code || '',
                onCopy,
                copied: copied === key,
                label: key,
              }),
              noteZh || noteEn
                ? h('p', { className: 'hv-example-note' }, noteZh || noteEn)
                : null,
              showEnglish && noteEn && noteEn !== noteZh
                ? h('p', { className: 'hv-en' }, noteEn) : null);
          }),
          examples.some(example => example.source !== 'official')
            ? h('p', { className: 'hv-example-note' },
              'AI 生成的示例用于快速上手；参数或函数可用性可能随 Houdini 版本变化，请以当前版本为准。')
            : null) : null,

        related.length ? h('section', { className: 'hv-section' },
          h('h3', null, '相关函数'),
          h('div', { className: 'hv-related' },
            related.map(name => h('button', {
              key: name,
              type: 'button',
              className: 'hv-chip hv-chip-link',
              onClick: () => onRelated(name),
              title: '查看 ' + name,
            }, name)))) : null,

        h('footer', { className: 'hv-detail-foot' },
          h('span', null, 'Houdini VEX 离线参考 · ' + (fn.category || '')),
          fn.url ? h('a', { href: fn.url, target: '_blank', rel: 'noreferrer' }, 'SideFX 原文') : null));
    }

    function Page() {
      const [index, setIndex] = React.useState({ status: 'loading', items: [], meta: {}, categories: [] });
      const [query, setQuery] = React.useState('');
      const [category, setCategory] = React.useState('all');
      const [active, setActive] = React.useState(0);
      const [limit, setLimit] = React.useState(PAGE_LIMIT);
      const [selected, setSelected] = React.useState(null);
      const [detail, setDetail] = React.useState({ status: 'idle' });
      const [mobileDetail, setMobileDetail] = React.useState(false);
      const [showEnglish, setShowEnglish] = React.useState(() => {
        try { return window.localStorage.getItem('dsh-houdini-vex:english') === '1'; }
        catch { return false; }
      });
      const [copied, setCopied] = React.useState('');
      const inputRef = React.useRef(null);
      const detailRef = React.useRef(null);
      const activeRef = React.useRef(null);
      const tokenRef = React.useRef(0);
      const copyTimer = React.useRef(0);

      React.useEffect(() => {
        let alive = true;
        fetchIndex().then(data => {
          if (!alive) return;
          const items = Array.isArray(data.items) ? data.items : [];
          setIndex({
            status: 'ready',
            items,
            meta: data.meta || {},
            categories: (Array.isArray(data.categories) ? data.categories : []).map(entry => ({
              name: entry.name || entry.id || '',
              name_zh: entry.name_zh || entry.zh || '',
              count: entry.count || 0,
            })).filter(entry => entry.name),
          });
        }).catch(error => {
          if (!alive) return;
          setIndex({ status: 'error', items: [], meta: {}, categories: [], error: String(error?.message || error) });
        });
        return () => { alive = false; };
      }, []);

      React.useEffect(() => {
        try { window.localStorage.setItem('dsh-houdini-vex:english', showEnglish ? '1' : '0'); }
        catch { /* private mode */ }
      }, [showEnglish]);

      const results = React.useMemo(() => {
        const items = index.items;
        const pool = category === 'all' ? items : items.filter(item => item.category === category);
        const q = normalize(query.trim());
        if (!q) return pool;
        const tokens = q.split(/\s+/).filter(Boolean);
        const scored = [];
        for (const item of pool) {
          const name = normalize(item.name);
          const tags = Array.isArray(item.tags) ? item.tags.join(' ') : '';
          const haystack = name + ' ' + normalize(item.category) + ' ' +
            normalize(item.category_zh) + ' ' + normalize(tags) + ' ' +
            normalize(item.summary_zh) + ' ' + normalize(item.summary_en) + ' ' +
            normalize(item.signature);
          if (!tokens.every(token => haystack.includes(token))) continue;
          let score = 0;
          if (name === q) score += 1000;
          else if (name.startsWith(q)) score += 600;
          else if (name.includes(q)) score += 320;
          if (normalize(item.category).includes(q)) score += 90;
          if (normalize(item.category_zh).includes(q)) score += 90;
          if (normalize(item.summary_zh).includes(q)) score += 45;
          if (normalize(item.summary_en).includes(q)) score += 30;
          if (tags && normalize(tags).split(/\s+/).includes(q)) score += 120;
          score -= name.length * 0.01;
          scored.push([score, item]);
        }
        scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name));
        return scored.map(entry => entry[1]);
      }, [index.items, query, category]);

      React.useEffect(() => {
        setActive(0);
        setLimit(PAGE_LIMIT);
      }, [query, category]);

      React.useEffect(() => {
        if (active >= results.length) setActive(Math.max(0, results.length - 1));
      }, [results.length, active]);

      React.useEffect(() => {
        if (!activeRef.current) return;
        activeRef.current.scrollIntoView({ block: 'nearest' });
      }, [active]);

      const select = React.useCallback(item => {
        if (!item) return;
        setSelected(item);
        setMobileDetail(true);
        const token = ++tokenRef.current;
        if (DETAIL_CACHE.has(item.id)) {
          setDetail({ status: 'ready', data: DETAIL_CACHE.get(item.id) });
          return;
        }
        setDetail({ status: 'loading' });
        fetchFunction(item.id).then(data => {
          if (token !== tokenRef.current) return;
          setDetail({ status: 'ready', data });
        }).catch(error => {
          if (token !== tokenRef.current) return;
          setDetail({ status: 'error', error: String(error?.message || error) });
        });
      }, []);

      React.useEffect(() => {
        if (detail.status === 'ready' && detailRef.current) detailRef.current.scrollTop = 0;
      }, [detail.status, detail.data]);

      const copy = React.useCallback((text, label) => {
        const done = () => {
          setCopied(label);
          window.clearTimeout(copyTimer.current);
          copyTimer.current = window.setTimeout(() => setCopied(''), 1600);
        };
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).then(done, () => {});
        } else {
          const area = document.createElement('textarea');
          area.value = text;
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          try { document.execCommand('copy'); done(); } catch { /* ignore */ }
          area.remove();
        }
      }, []);

      const related = React.useCallback(name => {
        const item = index.items.find(entry => entry.name === name);
        if (item) select(item);
        else setQuery(name);
      }, [index.items, select]);

      const focusSearch = React.useCallback(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, []);

      React.useEffect(() => {
        const onKey = event => {
          const meta = event.metaKey || event.ctrlKey;
          if (meta && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            focusSearch();
            return;
          }
          if (event.key === '/' && !meta && !event.altKey) {
            const target = event.target;
            const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
              target.isContentEditable);
            if (!typing) {
              event.preventDefault();
              focusSearch();
            }
          }
          if (event.key === 'Escape' && document.activeElement !== inputRef.current) {
            if (selected) { setMobileDetail(false); }
          }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [focusSearch, selected]);

      const onInputKeyDown = event => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setActive(value => Math.min(value + 1, results.length - 1));
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActive(value => Math.max(value - 1, 0));
        } else if (event.key === 'Enter') {
          if (results[active]) {
            event.preventDefault();
            select(results[active]);
          }
        } else if (event.key === 'Escape') {
          if (query) {
            event.preventDefault();
            setQuery('');
          }
        }
      };

      const visible = results.slice(0, limit);
      const total = index.items.length;
      const categories = index.categories.length
        ? index.categories
        : Array.from(new Set(index.items.map(item => item.category)))
          .map(name => ({ name, name_zh: CATEGORY_EN[name] || '', count: 0 }));

      const header = h('header', { className: 'hv-head' },
        h('div', { className: 'hv-head-inner' },
          h('div', { className: 'hv-head-row' },
            h('div', { className: 'hv-brand', 'data-window-drag': true },
              h('span', { className: 'hv-brand-mark' }, h(Logo)),
              h('div', { className: 'hv-brand-copy' },
                h('h1', null, 'Houdini VEX 速查'),
                h('p', null, '离线函数参考 · 中英对照'))),
            h('div', { className: 'hv-head-actions' },
              h('span', { className: 'hv-count' },
                index.status === 'ready' ? total + ' 个函数' : '加载中…'),
              h('button', {
                type: 'button',
                className: 'hv-toggle' + (showEnglish ? ' on' : ''),
                onClick: () => setShowEnglish(value => !value),
                title: '在中文说明下方同时显示英文原文',
                'aria-pressed': showEnglish,
              }, 'EN'))),
          h('div', { className: 'hv-search' },
            h('span', { className: 'hv-search-icon' }, h(SearchIcon)),
            h('input', {
              ref: inputRef,
              value: query,
              onChange: event => setQuery(event.target.value),
              onKeyDown: onInputKeyDown,
              placeholder: '搜索函数名、分类或功能，例如 chramp、点云、noise…',
              spellCheck: false,
              'aria-label': '搜索 VEX 函数',
            }),
            query ? h('button', {
              type: 'button',
              className: 'hv-search-clear',
              onClick: () => { setQuery(''); focusSearch(); },
              title: '清空',
            }, '×') : h('kbd', { className: 'hv-kbd' }, '/')),
          h('div', { className: 'hv-filter-row' },
            h('label', { className: 'hv-select-wrap' },
              h('span', null, '分类'),
              h('select', {
                value: category,
                onChange: event => setCategory(event.target.value),
              },
              h('option', { value: 'all' }, '全部（' + total + '）'),
              categories.map(entry => h('option', { key: entry.name, value: entry.name },
                (entry.name_zh || CATEGORY_EN[entry.name] || entry.name) +
                (entry.count ? '（' + entry.count + '）' : ''))))),
            h('span', { className: 'hv-result-count' },
              index.status === 'ready'
                ? (query.trim() || category !== 'all'
                  ? '匹配 ' + results.length + ' 个'
                  : '共 ' + total + ' 个')
                : ''))));

      let listBody;
      if (index.status === 'loading') {
        listBody = h('div', { className: 'hv-list-loading' },
          Array.from({ length: 9 }, (_, indexValue) =>
            h('div', { className: 'hv-list-skeleton', key: indexValue })));
      } else if (index.status === 'error') {
        listBody = h('div', { className: 'hv-list-error' },
          h('p', null, '数据加载失败'),
          h('code', null, index.error || 'unknown error'),
          h('button', { type: 'button', className: 'hv-btn', onClick: () => window.location.reload() },
            '重新加载'));
      } else if (!results.length) {
        listBody = h('div', { className: 'hv-list-empty' },
          h('p', null, '没有匹配的函数'),
          h('span', null, '换个关键词，或把分类切回「全部」。'));
      } else {
        listBody = h('div', { className: 'hv-list-scroll' },
          visible.map((item, indexValue) => h('button', {
            key: item.id,
            ref: indexValue === active ? activeRef : null,
            type: 'button',
            className: 'hv-result',
            'data-active': indexValue === active ? '1' : '0',
            onClick: () => select(item),
            onMouseEnter: () => setActive(indexValue),
            role: 'option',
            'aria-selected': selected?.id === item.id,
          },
          h('span', { className: 'hv-result-head' },
            h('span', { className: 'hv-result-name' }, item.name),
            h('span', { className: 'hv-result-cat' }, categoryLabel(item))),
          item.signature
            ? h('span', { className: 'hv-result-sig' }, item.signature)
            : null,
          item.summary_zh || item.summary_en
            ? h('span', { className: 'hv-result-sum' }, item.summary_zh || item.summary_en)
            : null)),
          results.length > visible.length
            ? h('button', {
              type: 'button',
              className: 'hv-more',
              onClick: () => setLimit(value => value + PAGE_LIMIT),
            }, '显示更多（还有 ' + (results.length - visible.length) + ' 个）')
            : h('div', { className: 'hv-list-end' }, '— 已显示全部 —'));
      }

      let detailBody;
      if (detail.status === 'loading') {
        detailBody = h(Skeleton);
      } else if (detail.status === 'error') {
        detailBody = h('div', { className: 'hv-detail-error' },
          h('p', null, '函数详情加载失败'),
          h('code', null, detail.error || 'unknown error'),
          h('button', { type: 'button', className: 'hv-btn', onClick: () => select(selected) },
            '重试'));
      } else if (detail.status === 'ready' && detail.data) {
        detailBody = h(FunctionDetail, {
          fn: detail.data,
          showEnglish,
          onRelated: related,
          onCopy: copy,
          copied,
          onBack: () => { setMobileDetail(false); inputRef.current?.focus(); },
        });
      } else {
        detailBody = h(Welcome, { items: index.items, onPick: select });
      }

      return h('div', {
        className: 'hv-page',
        'data-mobile-detail': mobileDetail && selected ? '1' : '0',
      },
      header,
      h('div', { className: 'hv-body' },
        h('aside', { className: 'hv-list', 'aria-label': '函数列表' },
          h('div', { className: 'hv-list-meta' },
            h('span', null, '函数'),
            h('span', { className: 'hv-list-meta-hint' }, '↑↓ 选择 · Enter 打开')),
          h('div', { className: 'hv-list-body', role: 'listbox', 'aria-label': '搜索结果' }, listBody)),
        h('main', { className: 'hv-detail', ref: detailRef }, detailBody)));
    }

    const STYLES = `
      .hv-page { --hv-bg: var(--dsw-alias-bg-base, #f7f7f8);
        --hv-surface: var(--dsw-alias-bg-layer-1, #ffffff);
        --hv-surface2: var(--dsw-alias-bg-layer-2, #f1f1f3);
        --hv-border: var(--dsw-alias-border-l1, #e6e6e9);
        --hv-border2: var(--dsw-alias-border-l2, #d5d5da);
        --hv-text: var(--dsw-alias-label-primary, #191919);
        --hv-muted: var(--dsw-alias-label-secondary, #5f5f68);
        --hv-faint: var(--dsw-alias-label-tertiary, #8b8b95);
        --hv-brand: var(--dsw-alias-brand-primary, #4d6bfe);
        --hv-hover: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.045));
        --hv-active: var(--dsw-alias-interactive-bg-active, rgba(0,0,0,.075));
        --hv-mono: ui-monospace, SFMono-Regular, "Cascadia Code", Consolas, "Liberation Mono", monospace;
        height: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
        background: var(--hv-bg); color: var(--hv-text); font-size: 13px; line-height: 1.55; }
      .hv-page *, .hv-page *::before, .hv-page *::after { box-sizing: border-box; }
      .hv-page h1, .hv-page h2, .hv-page h3, .hv-page p { margin: 0; }
      .hv-page button, .hv-page input, .hv-page select { font: inherit; color: inherit; }
      .hv-page :focus-visible { outline: 2px solid var(--hv-brand); outline-offset: 2px; }
      .hv-page ::selection { background: color-mix(in srgb, var(--hv-brand) 26%, transparent); }

      .hv-head { flex: 0 0 auto; border-bottom: 1px solid var(--hv-border);
        background: color-mix(in srgb, var(--hv-surface) 72%, var(--hv-bg)); }
      .hv-head-inner { width: 100%; max-width: 1240px; margin: 0 auto; padding: 16px 24px 12px; }
      .hv-head-row { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
      .hv-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .hv-brand-mark { display: inline-flex; align-items: center; justify-content: center;
        width: 34px; height: 34px; border-radius: 9px; flex: 0 0 auto;
        background: color-mix(in srgb, var(--hv-brand) 14%, transparent); color: var(--hv-brand); }
      .hv-brand-copy h1 { font-size: 15px; font-weight: 650; letter-spacing: -.01em; }
      .hv-brand-copy p { font-size: 11.5px; color: var(--hv-faint); margin-top: 1px; }
      .hv-head-actions { margin-left: auto; display: flex; align-items: center; gap: 10px; }
      .hv-count { font-size: 11.5px; color: var(--hv-faint); font-variant-numeric: tabular-nums; }
      .hv-toggle { height: 26px; min-width: 34px; padding: 0 8px; border: 1px solid var(--hv-border2);
        border-radius: 7px; background: transparent; color: var(--hv-faint); cursor: pointer;
        font-size: 11px; font-weight: 600; letter-spacing: .02em; }
      .hv-toggle:hover { background: var(--hv-hover); color: var(--hv-text); }
      .hv-toggle.on { background: color-mix(in srgb, var(--hv-brand) 14%, transparent);
        border-color: color-mix(in srgb, var(--hv-brand) 45%, transparent); color: var(--hv-brand); }

      .hv-search { position: relative; display: flex; align-items: center; gap: 8px;
        height: 40px; padding: 0 12px; border: 1px solid var(--hv-border2); border-radius: 10px;
        background: var(--hv-surface); box-shadow: 0 1px 2px rgba(0,0,0,.03);
        transition: border-color .15s, box-shadow .15s; }
      .hv-search:focus-within { border-color: color-mix(in srgb, var(--hv-brand) 60%, var(--hv-border2));
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--hv-brand) 14%, transparent); }
      .hv-search-icon { display: inline-flex; color: var(--hv-faint); flex: 0 0 auto; }
      .hv-search input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0;
        background: transparent; font-size: 13.5px; }
      .hv-search input::placeholder { color: var(--hv-faint); }
      .hv-kbd { flex: 0 0 auto; min-width: 20px; height: 20px; padding: 0 5px; display: inline-flex;
        align-items: center; justify-content: center; border: 1px solid var(--hv-border2);
        border-radius: 5px; color: var(--hv-faint); font-size: 11px; font-family: var(--hv-mono); }
      .hv-search-clear { flex: 0 0 auto; width: 22px; height: 22px; padding: 0; border: 0;
        border-radius: 50%; background: var(--hv-hover); color: var(--hv-muted); cursor: pointer;
        font-size: 15px; line-height: 1; }
      .hv-search-clear:hover { background: var(--hv-active); color: var(--hv-text); }
      .hv-filter-row { display: flex; align-items: center; gap: 12px; margin-top: 9px; }
      .hv-select-wrap { display: inline-flex; align-items: center; gap: 7px; font-size: 11.5px;
        color: var(--hv-faint); }
      .hv-select-wrap select { height: 26px; max-width: 240px; padding: 0 24px 0 8px;
        border: 1px solid var(--hv-border); border-radius: 6px; background: var(--hv-surface);
        color: var(--hv-text); font-size: 11.5px; cursor: pointer; }
      .hv-result-count { margin-left: auto; font-size: 11.5px; color: var(--hv-faint);
        font-variant-numeric: tabular-nums; }

      .hv-body { flex: 1; min-height: 0; width: 100%; max-width: 1240px; margin: 0 auto;
        display: grid; grid-template-columns: minmax(300px, 372px) minmax(0, 1fr); }
      .hv-list { min-height: 0; display: flex; flex-direction: column;
        border-right: 1px solid var(--hv-border); }
      .hv-list-meta { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between;
        padding: 9px 18px; font-size: 11px; color: var(--hv-faint); border-bottom: 1px solid
        color-mix(in srgb, var(--hv-border) 65%, transparent); }
      .hv-list-meta-hint { opacity: .8; }
      .hv-list-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; }
      .hv-list-scroll { padding: 6px 8px 18px; }
      .hv-result { display: block; width: 100%; text-align: left; border: 0; border-radius: 8px;
        padding: 8px 11px 9px; background: transparent; cursor: pointer; color: inherit;
        transition: background .12s; }
      .hv-result:hover { background: var(--hv-hover); }
      .hv-result[data-active="1"] { background: var(--hv-active);
        box-shadow: inset 2px 0 0 var(--hv-brand); }
      .hv-result-head { display: flex; align-items: baseline; gap: 8px; }
      .hv-result-name { font-family: var(--hv-mono); font-size: 13px; font-weight: 600;
        letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .hv-result-cat { margin-left: auto; flex: 0 0 auto; font-size: 10.5px; color: var(--hv-faint);
        max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .hv-result-sig { display: block; margin-top: 2px; font-family: var(--hv-mono);
        font-size: 10.5px; color: var(--hv-muted); white-space: nowrap; overflow: hidden;
        text-overflow: ellipsis; }
      .hv-result-sum { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
        overflow: hidden; margin-top: 3px; font-size: 11.5px; line-height: 1.45;
        color: var(--hv-muted); }
      .hv-more { display: block; width: calc(100% - 12px); margin: 8px 6px 0; padding: 8px;
        border: 1px dashed var(--hv-border2); border-radius: 7px; background: transparent;
        color: var(--hv-muted); font-size: 11.5px; cursor: pointer; }
      .hv-more:hover { background: var(--hv-hover); color: var(--hv-text); }
      .hv-list-end { padding: 14px 0 4px; text-align: center; font-size: 10.5px; color: var(--hv-faint); }
      .hv-list-loading { padding: 10px; }
      .hv-list-skeleton { height: 58px; margin: 4px 0; border-radius: 8px;
        background: linear-gradient(100deg, var(--hv-surface2) 30%, var(--hv-hover) 50%, var(--hv-surface2) 70%);
        background-size: 220% 100%; animation: hv-shimmer 1.4s infinite linear; }
      @keyframes hv-shimmer { to { background-position: -220% 0; } }
      .hv-list-empty, .hv-list-error { padding: 46px 24px; text-align: center; color: var(--hv-muted); }
      .hv-list-empty p, .hv-list-error p { font-size: 13px; font-weight: 600; margin-bottom: 6px; }
      .hv-list-empty span { font-size: 11.5px; color: var(--hv-faint); }
      .hv-list-error code { display: block; margin: 8px 0 14px; font-family: var(--hv-mono);
        font-size: 11px; color: var(--hv-faint); word-break: break-all; }

      .hv-detail { min-height: 0; overflow: auto; overscroll-behavior: contain; }
      .hv-detail-inner { width: 100%; max-width: 840px; margin: 0 auto; padding: 22px 34px 72px; }
      .hv-detail-top { display: flex; align-items: center; gap: 8px; }
      .hv-back { display: none; border: 0; background: transparent; color: var(--hv-brand);
        cursor: pointer; font-size: 12px; padding: 3px 7px 3px 0; }
      .hv-cat-pill { display: inline-flex; align-items: center; height: 21px; padding: 0 8px;
        border-radius: 999px; background: color-mix(in srgb, var(--hv-brand) 10%, transparent);
        color: color-mix(in srgb, var(--hv-brand) 82%, var(--hv-text)); font-size: 10.5px;
        font-weight: 600; letter-spacing: .01em; }
      .hv-flex { flex: 1; }
      .hv-source { font-size: 11.5px; color: var(--hv-faint); text-decoration: none; }
      .hv-source:hover { color: var(--hv-brand); text-decoration: underline; }
      .hv-fn-name { margin-top: 14px !important; font-family: var(--hv-mono); font-size: 26px;
        font-weight: 650; letter-spacing: -.03em; line-height: 1.2; word-break: break-word; }
      .hv-fn-summary { margin-top: 8px !important; font-size: 14px; color: var(--hv-muted);
        line-height: 1.6; }
      .hv-fn-summary-en { margin-top: 4px !important; }
      .hv-sigs { margin-top: 16px; display: flex; flex-direction: column; gap: 6px; }
      .hv-sig { position: relative; display: flex; align-items: flex-start; gap: 8px;
        padding: 10px 12px; border: 1px solid var(--hv-border); border-radius: 8px;
        background: var(--hv-surface2); }
      .hv-sig code { flex: 1; min-width: 0; font-family: var(--hv-mono); font-size: 12.5px;
        line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
      .hv-copy { flex: 0 0 auto; border: 1px solid var(--hv-border2); border-radius: 5px;
        background: var(--hv-surface); color: var(--hv-faint); font-size: 10.5px; padding: 1px 6px;
        cursor: pointer; white-space: nowrap; }
      .hv-copy:hover { color: var(--hv-text); background: var(--hv-hover); }
      .hv-copy-code { position: absolute; top: 7px; right: 7px; z-index: 1; opacity: 0;
        transition: opacity .12s; }
      .hv-code:hover .hv-copy-code, .hv-copy-code:focus-visible { opacity: 1; }

      .hv-section { margin-top: 28px; }
      .hv-section h3 { font-size: 12px; font-weight: 650; text-transform: uppercase;
        letter-spacing: .06em; color: var(--hv-faint); margin-bottom: 10px !important; }
      .hv-para { margin-bottom: 10px; }
      .hv-para p { font-size: 13.5px; line-height: 1.72; color: var(--hv-text); }
      .hv-en { color: var(--hv-faint) !important; font-size: 12px !important;
        line-height: 1.6 !important; margin-top: 4px !important; }
      .hv-en::before { content: "EN "; font-family: var(--hv-mono); font-size: 9px;
        letter-spacing: .08em; opacity: .55; }
      .hv-args { border: 1px solid var(--hv-border); border-radius: 9px; overflow: hidden; }
      .hv-arg { display: grid; grid-template-columns: minmax(90px, 168px) minmax(0, 1fr);
        gap: 12px; padding: 9px 12px; border-top: 1px solid var(--hv-border); }
      .hv-arg:first-child { border-top: 0; }
      .hv-arg-name code { font-family: var(--hv-mono); font-size: 11.5px; color: var(--hv-brand);
        word-break: break-word; }
      .hv-arg-body p { font-size: 12.5px; line-height: 1.62; color: var(--hv-text); }
      .hv-example { margin-bottom: 18px; }
      .hv-example-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
      .hv-example-title { font-size: 12.5px; font-weight: 600; }
      .hv-badge { font-size: 9.5px; font-weight: 600; letter-spacing: .02em; padding: 1px 6px;
        border-radius: 4px; }
      .hv-badge-off { background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 12%, transparent);
        color: var(--dsw-alias-state-success-primary, #15803d); }
      .hv-badge-ai { background: color-mix(in srgb, var(--hv-brand) 11%, transparent);
        color: color-mix(in srgb, var(--hv-brand) 85%, var(--hv-text)); }
      .hv-code { position: relative; border: 1px solid var(--hv-border); border-radius: 9px;
        background: var(--hv-surface2); overflow: hidden; }
      .hv-code pre { margin: 0; padding: 13px 16px; overflow: auto; font-family: var(--hv-mono);
        font-size: 12px; line-height: 1.65; tab-size: 2; }
      .hv-code code { font-family: inherit; }
      .hv-example-note { margin-top: 6px !important; font-size: 12px; line-height: 1.6;
        color: var(--hv-muted); }
      .hv-cm { color: light-dark(#7b8494, #8f98a8); font-style: italic; }
      .hv-st { color: light-dark(#0f766e, #5eead4); }
      .hv-nu { color: light-dark(#b45309, #fbbf24); }
      .hv-kw { color: light-dark(#7c3aed, #c4b5fd); font-weight: 600; }
      .hv-ty { color: light-dark(#0e7490, #67e8f9); }
      .hv-fn { color: light-dark(#1d4ed8, #93c5fd); }
      .hv-at { color: light-dark(#be185d, #f9a8d4); }
      .hv-related { display: flex; flex-wrap: wrap; gap: 6px; }
      .hv-chip { display: inline-flex; align-items: center; height: 26px; padding: 0 10px;
        border: 1px solid var(--hv-border2); border-radius: 999px; background: transparent;
        color: var(--hv-muted); font-size: 11.5px; cursor: pointer; }
      .hv-chip:hover { background: var(--hv-hover); color: var(--hv-text); border-color: var(--hv-faint); }
      .hv-chip-link { font-family: var(--hv-mono); font-size: 11px; }
      .hv-detail-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px;
        margin-top: 40px; padding-top: 12px; border-top: 1px solid var(--hv-border);
        font-size: 10.5px; color: var(--hv-faint); }
      .hv-detail-foot a { color: var(--hv-faint); text-decoration: none; }
      .hv-detail-foot a:hover { color: var(--hv-brand); text-decoration: underline; }

      .hv-welcome { max-width: 560px; margin: 0 auto; padding: 72px 34px; text-align: center; }
      .hv-welcome-mark { display: inline-flex; align-items: center; justify-content: center;
        width: 48px; height: 48px; border-radius: 13px; margin-bottom: 16px;
        background: color-mix(in srgb, var(--hv-brand) 12%, transparent); color: var(--hv-brand); }
      .hv-welcome h2 { font-size: 19px; font-weight: 650; letter-spacing: -.02em; }
      .hv-welcome p { margin-top: 8px !important; font-size: 13px; line-height: 1.65;
        color: var(--hv-muted); }
      .hv-quick { display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
        gap: 6px; margin-top: 20px; }
      .hv-quick-label { font-size: 10.5px; color: var(--hv-faint); margin-right: 2px; }
      .hv-kbd-hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
        gap: 4px; margin-top: 26px !important; font-size: 10.5px; color: var(--hv-faint); }
      .hv-kbd-hint kbd { min-width: 18px; height: 18px; padding: 0 4px; display: inline-flex;
        align-items: center; justify-content: center; border: 1px solid var(--hv-border2);
        border-bottom-width: 2px; border-radius: 4px; background: var(--hv-surface);
        font-family: var(--hv-mono); font-size: 10px; }
      .hv-dot { width: 2px; height: 2px; border-radius: 50%; background: var(--hv-faint);
        margin: 0 5px; opacity: .6; }
      .hv-skeleton-wrap { max-width: 840px; margin: 0 auto; padding: 26px 34px; }
      .hv-skeleton { border-radius: 6px; background: linear-gradient(100deg, var(--hv-surface2) 30%,
        var(--hv-hover) 50%, var(--hv-surface2) 70%); background-size: 220% 100%;
        animation: hv-shimmer 1.4s infinite linear; }
      .hv-skeleton-title { width: 38%; height: 26px; }
      .hv-skeleton-line { width: 72%; height: 11px; margin-top: 12px; }
      .hv-skeleton-line.short { width: 48%; }
      .hv-skeleton-block { width: 100%; height: 78px; margin-top: 16px; }
      .hv-detail-error { padding: 70px 34px; text-align: center; color: var(--hv-muted); }
      .hv-detail-error code { display: block; margin: 8px 0 16px; font-family: var(--hv-mono);
        font-size: 11px; color: var(--hv-faint); }
      .hv-btn { display: inline-flex; align-items: center; justify-content: center; height: 30px;
        padding: 0 12px; border: 1px solid var(--hv-border2); border-radius: 7px;
        background: var(--hv-surface); color: var(--hv-text); cursor: pointer; font-size: 12px; }
      .hv-btn:hover { background: var(--hv-hover); }

      @media (max-width: 860px) {
        .hv-head-inner { padding: 12px 16px 10px; }
        .hv-body { display: block; }
        .hv-list, .hv-detail { height: 100%; }
        .hv-page[data-mobile-detail="1"] .hv-list { display: none; }
        .hv-page[data-mobile-detail="0"] .hv-detail { display: none; }
        .hv-detail-inner { padding: 16px 18px 56px; }
        .hv-back { display: inline-flex; }
        .hv-fn-name { font-size: 22px; }
        .hv-arg { grid-template-columns: 1fr; gap: 3px; }
        .hv-welcome { padding: 48px 22px; }
        .hv-count { display: none; }
      }
      @media (prefers-reduced-motion: reduce) {
        .hv-list-skeleton, .hv-skeleton { animation: none; }
        .hv-copy-code { opacity: 1; }
      }
    `;

    const zh = {
      title: 'VEX 速查',
      subtitle: 'Houdini VEX 离线函数参考',
      search: '搜索函数名、分类或功能',
    };
    const en = {
      title: 'VEX Reference',
      subtitle: 'Offline Houdini VEX function reference',
      search: 'Search by name, category or description',
    };

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'houdini-vex: dictionaries');
      const t = ctx.locale.bind(NS);

      ctx.effect(() => {
        const style = document.createElement('style');
        style.dataset.houdiniVex = 'true';
        style.textContent = STYLES;
        document.head.appendChild(style);
        return () => style.remove();
      }, 'houdini-vex: styles');

      function PageView() {
        return h(Page);
      }

      function SidebarIcon({ size = 16 }) {
        return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': true },
        h('path', { d: 'M8.5 5 5 12l3.5 7M15.5 5 19 12l-3.5 7' }),
        h('circle', { cx: 12, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }));
      }

      ctx.effect(() => {
        const offPanel = ctx.slots.register({
          name: 'main',
          key: PANEL,
          locale: NS,
        }, PageView);
        const offRow = ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL,
          order: 18,
          label: () => t('title'),
          locale: NS,
        }, SidebarIcon);
        return () => {
          offRow?.();
          offPanel?.();
        };
      }, 'houdini-vex: sidebar page');
    }

    return { apply, inject };
  },
});
