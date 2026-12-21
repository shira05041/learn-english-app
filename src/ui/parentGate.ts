import type { SpeechEngine } from '../speech/SpeechRecognizer';
import { h } from './dom';

interface GateOptions {
  title: string;
  body: Node[];
  confirmLabel: string;
  declineLabel: string;
}

/** A dialog that only passes with the answer to a question young children cannot solve easily. */
function askParent({ title, body, confirmLabel, declineLabel }: GateOptions): Promise<boolean> {
  const a = 12 + Math.floor(Math.random() * 7);
  const b = 6 + Math.floor(Math.random() * 4);
  return new Promise((resolve) => {
    const answer = h('input', { id: 'gate-answer', inputmode: 'numeric', autocomplete: 'off', dir: 'ltr', required: true });
    const error = h('p', { class: 'error', role: 'alert' });
    const finish = (passed: boolean) => {
      dialog.close();
      dialog.remove();
      resolve(passed);
    };
    const dialog = h(
      'dialog',
      { class: 'card dialog', 'aria-labelledby': 'gate-title' },
      h('h2', { id: 'gate-title' }, title),
      ...body,
      h(
        'form',
        {
          onsubmit: (event) => {
            event.preventDefault();
            if (Number(answer.value) === a * b) return finish(true);
            error.textContent = 'התשובה לא נכונה. אפשר לנסות שוב.';
            answer.value = '';
            answer.focus();
          },
        },
        h('label', { for: 'gate-answer' }, 'שאלה להורים: כמה הם ', h('b', { dir: 'ltr', 'data-testid': 'gate-question' }, `${a} × ${b}`), '?'),
        answer,
        error,
        h(
          'div',
          { class: 'actions' },
          h('button', { type: 'submit', class: 'primary' }, confirmLabel),
          h('button', { type: 'button', class: 'quiet', onclick: () => finish(false) }, declineLabel),
        ),
      ),
    );
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function openParentGate(): Promise<boolean> {
  return askParent({ title: 'אזור להורים', body: [], confirmLabel: 'כניסה', declineLabel: 'חזרה' });
}

const DESTINATION: Record<SpeechEngine, string> = {
  azure: 'הקול נשלח לשירות זיהוי הדיבור Microsoft Azure והופך שם לטקסט.',
  web: 'הקול נשלח לשירות הזיהוי של יצרן הדפדפן (בכרום: גוגל) והופך שם לטקסט. למשחק אין שליטה על מה שנשמר שם.',
  mock: 'מצב בדיקה: אין הקלטה, והתשובות מוקלדות.',
  none: '',
};

export function askMicrophoneConsent(engine: SpeechEngine): Promise<boolean> {
  return askParent({
    title: 'אישור הורה לשימוש במיקרופון',
    body: [
      h('p', {}, 'במשחק הזה מתקדמים כשמדברים באנגלית בקול.'),
      h(
        'ul',
        {},
        h('li', {}, DESTINATION[engine]),
        h('li', {}, 'המשחק לא שומר הקלטות.'),
        h('li', {}, 'הטקסט שזוהה נשמר במכשיר הזה בלבד, ואפשר למחוק אותו באזור ההורים.'),
      ),
    ],
    confirmLabel: 'אישור המיקרופון',
    declineLabel: 'לשחק בלי מיקרופון',
  });
}
