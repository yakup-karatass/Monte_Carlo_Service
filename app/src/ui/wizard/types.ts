import type { Issues, WizardDraft } from "./draft";

export interface StepProps {
  draft: WizardDraft;
  update: (fn: (d: WizardDraft) => WizardDraft) => void;
  errors: Issues;
  warnings: Issues;
  /** True once the user has tried to continue from this step: show blocking errors. */
  show: boolean;
}
