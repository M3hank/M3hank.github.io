// CTF scoreboard. Flags are XOR-obfuscated so `grep CTF{` finds nothing.
(() => {
  const KEY = [0x4d, 0x33, 0x68, 0x61, 0x6e, 0x6b, 0x32, 0x30, 0x32, 0x36, 0x43, 0x54, 0x46, 0x7b, 0x7d, 0x5f];

  const decode = (bytes) => {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i] ^ KEY[i % 16] ^ (i * 7 + 3));
    }
    return out;
  };

  const FLAGS = [
    { id: 1, value: decode([13, 109, 63, 2, 5, 37, 44, 91, 97, 1, 100, 112, 34, 87, 71, 81, 13, 42, 217, 132, 210, 142, 240, 224, 241, 183, 165, 252, 244, 219, 220, 176, 202, 164]) },
    { id: 2, value: decode([13, 109, 63, 2, 8, 125, 106, 91, 111, 68, 127, 106, 117, 122, 108, 91, 13, 22, 154, 217, 148, 143, 204, 167, 198, 231, 202, 240, 178, 234, 206, 239, 154, 190, 228]) },
    { id: 3, value: decode([13, 109, 63, 2, 5, 37, 44, 91, 106, 7, 121, 91, 32, 86, 71, 7, 82, 58, 217, 182, 150, 205, 221, 224, 241, 219, 153, 252, 178, 214, 195, 178, 192, 190, 228]) },
    { id: 4, value: decode([13, 109, 63, 2, 23, 125, 109, 55, 103, 7, 59, 103, 98, 122, 41, 64, 97, 125, 133, 133, 190, 201, 205, 164, 236, 240, 165, 240, 178, 193, 156, 178, 194, 170, 228]) },
  ];

  const list = document.getElementById('ctf-list');
  const progress = document.getElementById('ctf-progress');
  if (!list || !progress) return;

  const solved = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem('ctf-solved') || '[]');
    if (Array.isArray(saved)) saved.forEach((id) => solved.add(id));
  } catch {}

  const save = () => {
    try { localStorage.setItem('ctf-solved', JSON.stringify([...solved])); } catch {}
  };

  const updateProgress = () => {
    progress.textContent = `found ${solved.size} / ${FLAGS.length}`;
  };

  const makeForm = (id, done) => {
    const form = document.createElement('form');
    form.className = 'ctf-form';
    form.innerHTML = done
      ? '<input value="••••••••" disabled aria-label="flag already solved"><button type="button" disabled>solved</button>'
      : '<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="CTF{...}"><button type="submit">submit</button>';

    if (!done) {
      form.querySelector('input').setAttribute('aria-labelledby', `ctf-label-${id}`);
    }
    return form;
  };

  const makeRow = ({ id, value }) => {
    const done = solved.has(id);

    const li = document.createElement('li');
    li.dataset.id = id;

    const wrap = document.createElement('div');
    const label = document.createElement('span');
    label.id = `ctf-label-${id}`;
    label.className = 'ctf-flag' + (done ? ' solved' : '');
    label.textContent = `flag ${id}`;

    const status = document.createElement('p');
    status.className = 'ctf-status';
    status.setAttribute('role', 'status');
    if (done) {
      status.classList.add('ok');
      status.textContent = 'already solved';
    }

    wrap.append(label, status);

    const form = makeForm(id, done);
    li.append(wrap, form);

    if (!done) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = form.querySelector('input');
        const guess = input.value.trim();
        if (!guess) return;

        if (guess.toLowerCase() === value.toLowerCase()) {
          solved.add(id);
          save();
          label.classList.add('solved');
          status.textContent = 'correct';
          status.className = 'ctf-status ok';
          // Replace only this form, so answers in the other fields survive.
          form.replaceWith(makeForm(id, true));
          updateProgress();

          const next = list.querySelector('.ctf-form input:not([disabled])');
          if (next) next.focus();
          return;
        }

        status.textContent = 'wrong flag';
        status.className = 'ctf-status no';
        input.select();
        setTimeout(() => {
          if (status.textContent === 'wrong flag') {
            status.textContent = '';
            status.className = 'ctf-status';
          }
        }, 2000);
      });
    }

    return li;
  };

  const render = () => {
    list.innerHTML = '';
    updateProgress();
    FLAGS.forEach((flag) => list.appendChild(makeRow(flag)));
  };

  render();
})();
