import React, { useMemo, useState } from 'react';
import { CheckCircle2, Circle, GraduationCap, Lightbulb, ArrowRight } from 'lucide-react';
import {
  buildGuideSteps,
  GUIDE_GLOSSARY,
  loadGuideProgress,
  markGuideProgress,
  type GuideActionId,
  type GuideProgress,
} from '../guide';
import { useStudio } from '../store';
import { Badge, Modal } from './ui';

export default function BeginnerGuide() {
  const project = useStudio((state) => state.project);
  const setUI = useStudio((state) => state.setUI);
  const setView = useStudio((state) => state.setView);
  const [progress, setProgress] = useState<GuideProgress>(() => loadGuideProgress());
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const steps = useMemo(() => buildGuideSteps(project, progress), [project, progress]);
  const required = steps.filter((step) => !step.optional);
  const completedRequired = required.filter((step) => step.done).length;
  const completedTotal = steps.filter((step) => step.done).length;
  const percent = Math.round((completedRequired / Math.max(1, required.length)) * 100);

  function close() {
    setUI({ guideOpen: false });
  }

  function openAction(action: GuideActionId) {
    const store = useStudio.getState();
    if (action === 'project') {
      store.setUI({ guideOpen: false, projectCenterOpen: true });
      return;
    }
    if (action === 'components') {
      setView('design');
      store.setUI({ guideOpen: false, view: 'design', leftOpen: true, leftTab: 'components' });
      return;
    }
    if (action === 'libraries') {
      store.setUI({ guideOpen: false, extensionsOpen: true });
      return;
    }
    if (action === 'styles') {
      setView('design');
      store.setUI({ guideOpen: false, view: 'design', rightOpen: true, rightTab: 'inspector' });
      return;
    }
    if (action === 'logic') {
      setView('logic');
      store.setUI({ guideOpen: false, view: 'logic' });
      return;
    }
    if (action === 'preview') {
      setProgress(markGuideProgress('previewed'));
      setView('preview');
      store.setUI({ guideOpen: false, view: 'preview' });
      return;
    }
    if (action === 'build') {
      setProgress(markGuideProgress('buildOpened'));
      store.setUI({ guideOpen: false, buildOpen: true });
      return;
    }
    if (action === 'signing') {
      setProgress(markGuideProgress('signingOpened'));
      store.setUI({ guideOpen: false, signingOpen: true });
    }
  }

  return (
    <Modal
      title="Обучение для новичков"
      subtitle="Восемь простых шагов от идеи до готового приложения Tauri · прогресс считается по вашему проекту"
      icon={<GraduationCap size={18} />}
      size="lg"
      className="guide-modal"
      onClose={close}
      footer={
        <>
          <span className="modal-foot-note">
            <Lightbulb size={13} /> Обучение ничего не меняет в проекте и настройках — это подсказки и быстрые переходы. Открыть снова: «Справка → Обучение для новичков».
          </span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-primary" onClick={close}>Понятно, приступим</button>
          </div>
        </>
      }
    >
      <div className="guide-layout">
        <div className="guide-progress-card">
          <div className="guide-progress-head">
            <div>
              <strong>Ваш прогресс</strong>
              <small>Обязательных шагов: {completedRequired} из {required.length} · всего отмечено: {completedTotal} из {steps.length}</small>
            </div>
            <Badge tone={completedRequired === required.length ? 'success' : 'accent'}>{percent}%</Badge>
          </div>
          <div className="guide-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Прогресс обучения">
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>

        <ol className="guide-steps">
          {steps.map((step) => (
            <li key={step.id} className={`guide-step ${step.done ? 'is-done' : ''} ${step.optional ? 'is-optional' : ''}`}>
              <span className="guide-step-marker" aria-hidden="true">
                {step.done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
              </span>
              <div className="guide-step-body">
                <div className="guide-step-title">
                  <strong>{step.number}. {step.title}</strong>
                  {step.done ? <Badge tone="success">готово</Badge> : null}
                  {step.optional ? <Badge tone="neutral">необязательно</Badge> : null}
                </div>
                <p>{step.summary}</p>
                <small className="guide-step-tip"><Lightbulb size={12} /> {step.tip}</small>
              </div>
              <button type="button" className="btn btn-ghost btn-sm guide-step-action" onClick={() => openAction(step.action)}>
                {step.actionLabel} <ArrowRight size={13} />
              </button>
            </li>
          ))}
        </ol>

        <section className="guide-glossary">
          <button
            type="button"
            className="guide-glossary-toggle"
            onClick={() => setGlossaryOpen((value) => !value)}
            aria-expanded={glossaryOpen}
          >
            <GraduationCap size={14} /> Словарь терминов для новичка {glossaryOpen ? '▲' : '▼'}
          </button>
          {glossaryOpen ? (
            <dl className="guide-glossary-grid">
              {GUIDE_GLOSSARY.map((item) => (
                <div key={item.term}>
                  <dt>{item.term}</dt>
                  <dd>{item.description}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </section>
      </div>
    </Modal>
  );
}
