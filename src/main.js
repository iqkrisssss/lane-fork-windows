const { invoke } = window.__TAURI__.core;
const { open } = window.__TAURI__.dialog;

const $ = (id) => document.getElementById(id);
let queue = [];
let index = -1;
let playing = false;
let dragging = false;

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const name = (p) => p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');

function render() {
  $('list').innerHTML = '';
  $('empty').style.display = queue.length ? 'none' : 'block';
  queue.forEach((p, i) => {
    const li = document.createElement('li');
    li.textContent = name(p);
    if (i === index) li.className = 'active';
    li.onclick = () => playAt(i);
    $('list').appendChild(li);
  });
}

async function playAt(i) {
  if (i < 0 || i >= queue.length) return;
  index = i;
  await invoke('play', { path: queue[i] });
  $('title').textContent = name(queue[i]);
  playing = true;
  $('toggle').textContent = '⏸';
  render();
}

$('add').onclick = async () => {
  const res = await open({
    multiple: true,
    filters: [{ name: 'Audio', extensions: ['mp3', 'flac', 'ogg', 'wav', 'm4a', 'aac'] }],
  });
  if (!res) return;
  const files = Array.isArray(res) ? res : [res];
  queue = queue.concat(files);
  render();
  if (index < 0) playAt(0);
};

$('toggle').onclick = async () => {
  if (index < 0) return;
  if (playing) { await invoke('pause'); playing = false; $('toggle').textContent = '▶'; }
  else { await invoke('resume'); playing = true; $('toggle').textContent = '⏸'; }
};
$('next').onclick = () => playAt((index + 1) % Math.max(queue.length, 1));
$('prev').onclick = () => playAt((index - 1 + queue.length) % Math.max(queue.length, 1));
$('vol').oninput = (e) => invoke('set_volume', { value: parseFloat(e.target.value) });
$('pos').onmousedown = () => (dragging = true);
$('pos').onchange = async (e) => {
  await invoke('seek', { position: parseFloat(e.target.value) });
  dragging = false;
};

setInterval(async () => {
  if (index < 0) return;
  const st = await invoke('get_status');
  if (st.error) { $('title').textContent = 'Ошибка: ' + st.error; return; }
  $('dur').textContent = fmt(st.duration);
  $('pos').max = st.duration || 1;
  if (!dragging) { $('pos').value = st.position; $('cur').textContent = fmt(st.position); }
  if (st.finished) playAt(index + 1 < queue.length ? index + 1 : 0);
}, 250);
