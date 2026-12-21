import type { AudioManager } from '../audio/audioManager';
import { systemClip, turnClips, type Clip, type SystemLine } from '../core/audioClips';
import { MissionRunner, type Attempt, type MissionResult } from '../core/missionRunner';
import type { Mission } from '../core/schema';
import type { Stage } from '../scene/stage';
import { SpeechError, type SpeechRecognizer } from '../speech/SpeechRecognizer';
import type { AttemptLog } from '../storage/attemptLog';
import type { ProgressStore } from '../storage/progressStore';
import { GameScreen } from '../ui/gameScreen';

export interface SessionServices {
  audio: AudioManager;
  recognizer: SpeechRecognizer;
  stage: Stage;
  store: ProgressStore;
  log: AttemptLog;
}

/** Plays one mission: connects the rules in MissionRunner to sound, speech, the scene and the screen. */
export class MissionSession {
  readonly screen: GameScreen;
  private readonly runner: MissionRunner;
  private left = false;
  private finish: (result: MissionResult | null) => void = () => {};

  constructor(
    private readonly mission: Mission,
    private readonly services: SessionServices,
    /** False when the parent declined the microphone or the browser cannot recognize speech. */
    private readonly speechEnabled: boolean,
  ) {
    this.screen = new GameScreen(
      mission,
      {
        onMic: () => this.run(this.listen()),
        onLeave: () => this.leave(),
        onChoose: (answer) => this.run(this.choose(answer)),
        onHear: (line) => this.run(this.hear(line)),
        onHearChoice: (answer) => this.run(this.hearChoice(answer)),
      },
      speechEnabled,
    );
    this.runner = new MissionRunner(mission, (state) => this.screen.render(state));
  }

  /** Resolves with the result, or null when the child went back to the map. */
  play(): Promise<MissionResult | null> {
    return new Promise((resolve, reject) => {
      this.finish = resolve;
      this.fail = reject;
      this.services.stage.reset();
      this.runner.start();
      this.run(this.introduceTurn());
    });
  }

  private fail: (error: unknown) => void = () => {};

  private run(work: Promise<void>): void {
    work.catch((error: unknown) => {
      if (this.left) return;
      this.leave(false);
      this.fail(error);
    });
  }

  private leave(settle = true): void {
    this.left = true;
    this.services.audio.stop();
    this.services.recognizer.abort();
    if (settle) this.finish(null);
  }

  private get clips() {
    return turnClips(this.mission, this.runner.state.turnIndex);
  }

  private async introduceTurn(): Promise<void> {
    await this.say(this.clips.npc);
    if (this.left) return;
    await this.say(this.clips.goal);
    if (this.left) return;
    this.runner.npcDone();
    if (!this.speechEnabled) {
      this.runner.reportFault('unsupported');
      if (this.runner.state.turnIndex === 0) await this.saySystem('pick');
      if (!this.left) this.runner.feedbackDone();
    }
  }

  private async listen(): Promise<void> {
    if (this.runner.state.status !== 'awaiting_input') return;
    const { audio, recognizer, store, log } = this.services;
    audio.stop();
    audio.effect('listen');
    const { turn } = this.runner.state;
    this.runner.beginListening();
    try {
      const { alternatives, speechEndedAt } = await recognizer.listen({
        phraseHints: turn.phrase_hints,
        onPartial: (text) => this.screen.showHeard(text),
        onLevel: (level) => this.screen.setLevel(level),
        onSpeechEnd: () => this.runner.endListening(),
      });
      if (this.left) return;
      const attempt = this.runner.submitSpeech(alternatives);
      void log.addAttempt(attempt, recognizer.engine, performance.now() - speechEndedAt);
      store.recordAttempt(attempt);
      this.screen.showHeard(attempt.evaluation.transcript);
      await this.react(attempt);
    } catch (error) {
      if (this.left) return;
      if (!(error instanceof SpeechError)) throw error;
      const fault = error.kind === 'aborted' ? 'network' : error.kind;
      console.warn('Speech recognition failed', error);
      void log.addFault(this.mission.id, turn.id, this.runner.state.failures + 1, recognizer.engine, fault);
      this.runner.reportFault(fault);
      await this.saySystem('fault');
      if (!this.left) this.runner.feedbackDone();
    }
  }

  private async choose(answer: string): Promise<void> {
    if (this.runner.state.status !== 'awaiting_input') return;
    this.services.audio.stop();
    const attempt = this.runner.choose(answer);
    void this.services.log.addAttempt(attempt, this.services.recognizer.engine, null);
    await this.react(attempt);
  }

  private async react(attempt: Attempt): Promise<void> {
    if (attempt.evaluation.outcome === 'fail') await this.encourage(attempt);
    else await this.celebrate(attempt);
  }

  private async encourage({ evaluation, input }: Attempt): Promise<void> {
    const { audio, stage } = this.services;
    audio.effect('retry');
    void stage.encourage();

    if (evaluation.reason === 'empty') await this.saySystem('not_heard');
    else {
      await this.saySystem(evaluation.reason === 'forbidden_word' ? 'other_word' : 'almost');
      if (input === 'speech' && !this.left) await this.presentHint();
    }
    if (!this.left) this.runner.feedbackDone();
  }

  /** Reads out the help that was just added, since many players cannot read yet. */
  private async presentHint(): Promise<void> {
    const { hint, model, modelSlow } = this.clips;
    switch (this.runner.state.hintLevel) {
      case 'hint_he':
        return this.say(hint);
      case 'listen':
        await this.saySystem('listen');
        if (!this.left) await this.say(model);
        return;
      case 'repeat':
        await this.saySystem('repeat');
        if (!this.left) await this.say(modelSlow, true);
        return;
      case 'choices':
        return this.saySystem('pick');
    }
  }

  private async celebrate({ evaluation, input }: Attempt): Promise<void> {
    const { audio, stage } = this.services;
    const { turn } = this.runner.state;
    const { reply } = this.clips;
    audio.effect('success');
    if (input === 'speech') {
      const bonus = turn.accept.bonus[0];
      this.screen.showMessage(evaluation.outcome === 'partial' && bonus ? `יפה מאוד! אפשר להוסיף גם: ${bonus}` : 'מצוין!');
    }
    for (const animation of turn.on_success.animation) {
      await stage.play(animation);
      if (this.left) return;
    }
    if (reply) {
      await this.say(reply);
      if (this.left) return;
    }
    const result = this.runner.advance();
    if (result) this.finish(result);
    else await this.introduceTurn();
  }

  private async hear(line: 'npc' | 'goal' | 'hint' | 'model' | 'modelSlow'): Promise<void> {
    if (this.runner.state.status !== 'awaiting_input') return;
    await this.say(this.clips[line], line === 'modelSlow');
  }

  private async hearChoice(answer: string): Promise<void> {
    if (this.runner.state.status !== 'awaiting_input') return;
    const clip = this.clips.choices.find((choice) => choice.text === answer);
    if (clip) await this.say(clip);
  }

  private saySystem(line: SystemLine): Promise<void> {
    return this.say(systemClip(line));
  }

  private async say(clip: Clip, withHighlight = false): Promise<void> {
    const { audio, stage } = this.services;
    stage.setVoiceLevel(clip.voice === 'npc' ? () => audio.level() : () => 0);
    await audio.play(clip, withHighlight ? (index) => this.screen.highlight(index) : undefined);
    if (withHighlight) this.screen.highlight(null);
  }
}
