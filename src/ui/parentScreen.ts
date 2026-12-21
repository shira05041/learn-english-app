import type { Mission } from '../core/schema';
import type { SpeechEngine } from '../speech/SpeechRecognizer';
import { summarize, type AttemptLog } from '../storage/attemptLog';
import type { ProgressStore } from '../storage/progressStore';
import { english, h, starRow } from './dom';

interface ParentOptions {
  missions: Mission[];
  store: ProgressStore;
  log: AttemptLog;
  engine: SpeechEngine;
  onClose: () => void;
}

const ENGINE_NAMES: Record<SpeechEngine, string> = {
  moonshine: 'Moonshine, במכשיר עצמו',
  web: 'זיהוי הדיבור של הדפדפן',
  mock: 'מצב בדיקה בהקלדה',
  none: 'לא זמין בדפדפן הזה',
};

export async function parentScreen({ missions, store, log, engine, onClose }: ParentOptions): Promise<HTMLElement> {
  const records = await log.all().catch(() => []);
  const { turnsCompleted, withinTwoAttempts, medianLatencyMs } = summarize(records);
  const { progress, weakWords } = store;
  const status = h('p', { class: 'status', role: 'status' });

  const exportLog = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 1)], { type: 'application/json' }));
    h('a', { href: url, download: `attempts-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const revoke = h(
    'button',
    {
      type: 'button',
      disabled: progress.consent === null,
      onclick: () => {
        store.setConsent(null);
        revoke.disabled = true;
        status.textContent = 'אישור המיקרופון בוטל. המשחק יבקש אישור מחדש.';
      },
    },
    'ביטול אישור המיקרופון',
  );

  let armed = false;
  const erase = h(
    'button',
    {
      type: 'button',
      class: 'danger',
      onclick: async () => {
        if (!armed) {
          armed = true;
          erase.textContent = 'ללחוץ שוב כדי למחוק הכול';
          return;
        }
        try {
          await log.clear();
        } catch (error) {
          console.warn(error);
          status.textContent = 'יומן הניסיונות לא נמחק. אפשר לנסות שוב.';
          return;
        }
        store.reset();
        onClose();
      },
    },
    'מחיקת ההתקדמות והיומן',
  );

  return h(
    'main',
    { class: 'screen parents' },
    h(
      'div',
      { class: 'card' },
      h('h1', {}, 'אזור להורים'),
      h('h2', {}, 'משימות'),
      h(
        'ul',
        { class: 'plain' },
        ...missions.map((mission) => h('li', {}, mission.title_he, starRow(progress.missions[mission.id]?.stars ?? 0))),
      ),
      h('h2', {}, 'מילים לתרגול נוסף'),
      weakWords.length > 0
        ? h('p', { class: 'words' }, ...weakWords.map((word) => english(word, 'word')))
        : h('p', {}, 'עדיין אין מילים שחזרו עליהן טעויות.'),
      h('h2', {}, 'נתוני מבחן המשתמשים'),
      h(
        'dl',
        {},
        h('dt', {}, 'תורות שהושלמו'),
        h('dd', {}, String(turnsCompleted)),
        h('dt', {}, 'מהם בדיבור, עד שני ניסיונות'),
        h('dd', {}, String(withinTwoAttempts)),
        h('dt', {}, 'זמן משוב חציוני'),
        h('dd', {}, medianLatencyMs === null ? 'אין נתונים' : `${(medianLatencyMs / 1000).toFixed(2)} שניות`),
        h('dt', {}, 'מנוע זיהוי'),
        h('dd', {}, ENGINE_NAMES[engine]),
      ),
      h('p', { class: 'note' }, 'היומן כולל את הטקסט שזוהה, בלי הקלטות ובלי פרטים מזהים. הוא נשאר במכשיר עד שמייצאים או מוחקים אותו.'),
      h(
        'div',
        { class: 'actions' },
        h('button', { type: 'button', disabled: records.length === 0, onclick: exportLog }, `ייצוא היומן (${records.length})`),
        revoke,
        erase,
      ),
      status,
      h('button', { type: 'button', class: 'primary', onclick: onClose }, 'חזרה למשחק'),
    ),
  );
}
