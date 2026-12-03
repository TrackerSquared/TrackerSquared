import { Link, useNavigate } from "react-router-dom";
import { useUrlState } from "../hooks/useUrlState";
import { useStepDirection } from "../hooks/useStepDirection";
import { oneOfParam } from "../utils/viewState";
import { StepIndicator, type WizardStep } from "../components/wizard/StepIndicator";
import { WizardStepPanel } from "../components/wizard/WizardStepPanel";
import { WizardFooter } from "../components/wizard/WizardFooter";
import { IntegrationsSettingsPanel } from "../components/settings/IntegrationsSettingsPanel";
import { SettingsPanelHeader } from "../components/settings/SettingsPanelHeader";
import { Button } from "../components/ui/Button";
import { buttonClass } from "../components/ui/buttonStyles";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell";
import { NAV_ROOT_STATE } from "../utils/navigationOrigins";
import { WELCOME_STEPS, WELCOME_STEP_TEXT, type WelcomeStep } from "../ui/onboarding/steps";
import { WelcomeSummary } from "../ui/onboarding/WelcomeSummary";
import { WelcomeTrackers } from "../ui/onboarding/WelcomeTrackers";
import { WelcomeSettings } from "../ui/onboarding/WelcomeSettings";

const STEP_PARAM = oneOfParam<WelcomeStep>(WELCOME_STEPS);
const INDICATOR_STEPS: WizardStep<WelcomeStep>[] = WELCOME_STEPS.map((id) => ({ id, label: WELCOME_STEP_TEXT[id].label }));
const LOCKED: WelcomeStep[] = ["account"];

// First-run setup after the account is created: the optional services
// first, so each tracker added next can be linked to them in its own wizard,
// then trackers, settings (webhooks and update checks) and a summary. Steps
// reuse what Settings shows where they can, so there's one way to set each
// thing up; update checks are the exception, a yes or no that saves on click
// rather than Settings' Save button. Nothing is saved about the wizard itself; the summary reads
// what's set up from the server, so it can be left and come back to at any
// time (it lives at /welcome).
export function Welcome() {
    const navigate = useNavigate();
    // In the URL, so Back steps through the wizard and returning from another
    // page lands on the same step.
    const [urlStep, setStep] = useUrlState("step", STEP_PARAM, "integrations", { history: "push" });
    // The account step is only ever shown as done.
    const step = urlStep === "account" ? "integrations" : urlStep;
    const index = WELCOME_STEPS.indexOf(step);
    const direction = useStepDirection(index);
    const text = WELCOME_STEP_TEXT[step];

    const goTo = (next: WelcomeStep) => {
        setStep(next);
        window.scrollTo({ top: 0 });
    };
    const finish = () => navigate("/", { state: NAV_ROOT_STATE });

    return (
        <PageShell>
            <div className="space-y-4">
                <PageHeader title="Welcome to Tracker Squared" subtitle="A few optional steps to get started. Everything here can be changed later in Settings." />
                <StepIndicator steps={INDICATOR_STEPS} current={step} onSelect={goTo} locked={LOCKED} />
            </div>

            <WizardStepPanel stepKey={step} direction={direction} className="space-y-6">
                <SettingsPanelHeader title={text.title} subtitle={text.description} />
                {step === "integrations" && <IntegrationsSettingsPanel embedded />}
                {step === "trackers" && <WelcomeTrackers />}
                {step === "settings" && <WelcomeSettings />}
                {step === "done" && <WelcomeSummary onEdit={goTo} />}
            </WizardStepPanel>

            <WizardFooter
                start={
                    step !== "done" && (
                        <Link to="/" state={NAV_ROOT_STATE} className={buttonClass("secondary")}>
                            Skip setup
                        </Link>
                    )
                }
            >
                {index > 1 && <Button onClick={() => goTo(WELCOME_STEPS[index - 1])}>Back</Button>}
                {step === "done" ? (
                    <Button variant="primary" onClick={finish}>
                        Go to dashboard
                    </Button>
                ) : (
                    <Button variant="primary" onClick={() => goTo(WELCOME_STEPS[index + 1])}>
                        {WELCOME_STEPS[index + 1] === "done" ? "Finish" : "Next"}
                    </Button>
                )}
            </WizardFooter>
        </PageShell>
    );
}
