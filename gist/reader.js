'use strict';
const $ = selector => document.querySelector(selector);
const api = 'https://api.github.com/gists/' + $('#source').pathname.split('/').pop();
const markdown = window.markdownit?.({html:false}).disable('image');
const promptName = 'axiom-planning-prompt.txt';
const promptMarkdown = window.markdownit?.({html:false, linkify:true, breaks:true}).disable('image');
let files, current, preview, copyTimer;

function renderPrompt(article, text) {
  // The plain-text title precedes Markdown sections and indented examples.
  const source = text.replace(/^AXIOM — /, '# AXIOM — ');
  article.innerHTML = promptMarkdown.render(source);
  const headings = [...article.querySelectorAll('h1,h2,h3')];
  if (!headings.length) return;
  const jump = document.createElement('select');
  jump.id = 'sections';
  jump.setAttribute('aria-label', 'Jump to section');
  jump.add(new Option('Contents', ''));
  headings.forEach((heading, index) => {
    const prefix = heading.tagName === 'H3' ? '    ↳ ' : '';
    jump.add(new Option(prefix + heading.textContent, index));
    heading.tabIndex = -1;
  });
  jump.onchange = () => {
    if (!jump.value) return;
    const target = headings[jump.value];
    target.focus({preventScroll:true});
    target.scrollIntoView();
    jump.value = '';
  };
  $('#mode').before(jump);
}

function draw() {
  const article = $('article');
  const raw = document.createElement('pre');
  raw.textContent = current.content;
  if (current.filename.endsWith('.txt')) raw.className = 'prose';
  $('#sections')?.remove();
  article.classList.toggle('prompt', preview === 'Prompt');
  article.replaceChildren(raw);
  if (preview === 'Prompt') renderPrompt(article, current.content);
  if (preview === 'Markdown') article.innerHTML = markdown.render(current.content);
  if (preview === 'Graph') {
    const frame = document.createElement('iframe');
    frame.title = 'Atlas graph';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.srcdoc = current.content;
    article.replaceChildren(frame);
  }
  $('#mode').textContent = preview ? 'Source' : 'Preview';
}

function select() {
  const file = files.find(f => encodeURIComponent(f.filename) === location.hash.slice(1))
    || files[0];
  current = file;
  $('#name').textContent = file.filename;
  $('#copy').textContent = 'Copy';
  for (const link of document.querySelectorAll('nav a')) {
    if (link.textContent === file.filename) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const format = file.format;
  preview = format;
  $('#mode').hidden = !format;
  $('#mode').onclick = () => {
    preview = preview ? null : format;
    draw();
  };
  draw();
  if (location.hash) {
    $('nav [aria-current]').scrollIntoView({block:'nearest',inline:'nearest'});
    window.scrollTo(0, 0);
  }
}

$('#copy').onclick = async () => {
  const file = current;
  let label;
  try {
    await navigator.clipboard.writeText(file.content);
    label = 'Copied';
  } catch {
    label = 'Copy failed';
  }
  if (file !== current) return;
  $('#copy').textContent = label;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => $('#copy').textContent = 'Copy', 1800);
};

async function load() {
  $('#retry').hidden = true;
  $('#status').textContent = 'Loading files…';
  let data, cached = false;
  try {
    const response = await fetch(api,{signal:AbortSignal.timeout(12000),cache:'no-cache'});
    if (!response.ok) throw Error();
    data = await response.json();
    if (data.truncated || !Object.keys(data.files).length ||
        Object.values(data.files).some(f => f.truncated || typeof f.content !== 'string')) throw Error();
    try { sessionStorage.setItem(api, JSON.stringify(data)); } catch {}
  } catch {
    data = null;
    try { data = JSON.parse(sessionStorage.getItem(api)); } catch {}
    $('#retry').hidden = false;
    $('#status').textContent = 'Could not load the Gist. Retry or open GitHub above.';
    if (!data) return;
    cached = true;
  }
  files = Object.values(data.files);
  const promptIndex = files.findIndex(f => f.filename === promptName);
  if (promptIndex > 0) files.unshift(files.splice(promptIndex, 1)[0]);
  for (const file of files) {
    if (promptMarkdown && file.filename === promptName) file.format = 'Prompt';
    if (markdown && /\.md$/i.test(file.filename)) file.format = 'Markdown';
    // Only the reviewed, standalone Atlas version may run inside the sandbox.
    if (file.filename === 'atlas-graph.html' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(file.content));
      const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
      if (hex === '6a9a9b330c3216234d43a6952a89bce638079064059b25761c6949ac27affd76') file.format = 'Graph';
    }
  }
  $('#status').textContent = (cached ? 'Cached · ' : '') + files.length + ' files · ' + data.updated_at.slice(0,10);
  $('nav').replaceChildren(...files.map(file => {
    const a = document.createElement('a');
    a.href = '#' + encodeURIComponent(file.filename);
    a.textContent = file.filename;
    return a;
  }));
  $('section').hidden = false;
  window.onhashchange = select;
  select();
}

$('#retry').onclick = load;
load();
