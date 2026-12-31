import { modal } from './navigation.js';
import { el } from './dom.js';

const client = new convex.ConvexHttpClient(CONVEX_URL);

// A small box for suggesting a game. It says right away what became of the suggestion.
export function suggestGame() {
  const box = el('dialog'), body = el('div');
  box.id = 'suggestBox';
  box.setAttribute('aria-labelledby', 'suggestTitle');
  const close = el('button', '', '×');
  close.id = 'closeSuggest';
  close.ariaLabel = 'Close';
  close.onclick = () => box.close();
  box.onclose = () => box.remove();
  box.append(close, body);
  document.body.append(box);
  const title = words => {
    const h = el('h2', '', words);
    h.id = 'suggestTitle';
    return h;
  };

  function ask() {
    const form = el('form'), what = el('textarea'), label = el('label'), dev = el('input');
    const send = el('button', 'go', 'Send'), problem = el('p');
    what.placeholder = 'A Steam link, a name, or anything you want to tell us';
    what.ariaLabel = what.placeholder;
    what.required = true;
    what.maxLength = 500;
    dev.type = 'checkbox';
    label.append(dev, 'I worked on this game');
    const fair = el('p', 'small', 'Players guess how many reviews it has, then see the real number. If you want it taken out, email ');
    const mail = el('a', '', 'support@flopcast.io');
    mail.href = 'mailto:support@flopcast.io';
    fair.append(mail, '.');
    dev.onchange = () => { fair.hidden = !dev.checked; };
    dev.onchange();
    problem.role = 'alert';
    form.append(what, label, fair, send, problem);
    form.onsubmit = async e => {
      e.preventDefault();
      if (send.disabled) return;
      send.disabled = true;
      send.textContent = 'Checking…';
      problem.textContent = '';
      try {
        done(await client.action(convex.anyApi.suggestions.suggest, { text: what.value, dev: dev.checked }));
      } catch (e) {
        problem.textContent = typeof e.data === 'string' ? e.data : 'Couldn’t send that. Please try again.';
        send.disabled = false;
        send.textContent = 'Send';
      }
    };
    body.replaceChildren(title('Suggest a game'), el('p', '', 'We look at every one. If we pick yours, it joins Free play and might even turn up in a Daily.'), form);
    if (box.open) what.focus();
  }

  function done({ state, name, why }) {
    const game = name || 'That game';
    const [heading, words] = {
      here: ['Already in!', `${game} is in Flopcast.`],
      review: ['Thanks!', `${name ?? 'Your suggestion'} is on our list to look at.`],
      no: ['Not this one', `${name ? name + ' doesn’t fit yet. ' : ''}${why}`],
      note: ['Thanks!', 'We’ll read it and take a look.'],
    }[state];
    const again = el('button', 'go', 'Suggest another');
    again.onclick = () => ask();
    const text = el('p', '', words);
    text.role = 'status';
    body.replaceChildren(title(heading), text, again);
    again.focus();
  }

  ask();
  modal(box, suggestGame);
  box.querySelector('textarea').focus();
}
