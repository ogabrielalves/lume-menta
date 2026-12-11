import type { MessageKey } from "@/locales";

export type StepId = "server" | "credentials" | "security" | "review";

export type Step = {
  id: StepId;
  label: MessageKey;
  hint: MessageKey;
  title: MessageKey;
  description: MessageKey;
};

const STEPS: Step[] = [
  {
    id: "server",
    label: "connectionForm.server",
    hint: "connectionForm.serverHint",
    title: "connectionForm.serverTitle",
    description: "connectionForm.serverDescription",
  },
  {
    id: "credentials",
    label: "connectionForm.credentials",
    hint: "connectionForm.credentialsHint",
    title: "connectionForm.credentialsTitle",
    description: "connectionForm.credentialsDescription",
  },
  {
    id: "security",
    label: "connectionForm.security",
    hint: "connectionForm.securityHint",
    title: "connectionForm.securityTitle",
    description: "connectionForm.securityDescription",
  },
  {
    id: "review",
    label: "connectionForm.review",
    hint: "connectionForm.reviewHint",
    title: "connectionForm.reviewTitle",
    description: "connectionForm.reviewDescription",
  },
];

const FILE_BASED_STEP_IDS: StepId[] = ["server", "review"];

export function getSteps(isFileBased: boolean): Step[] {
  if (!isFileBased) return STEPS;

  return STEPS.filter((step) => FILE_BASED_STEP_IDS.includes(step.id));
}
