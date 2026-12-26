
import {
  Check,
  LockKeyhole,
  BookOpen,
  IndianRupee,
  Layers3,
  ClipboardCheck,
} from "lucide-react";

export type CourseEditorStep = 1 | 2 | 3 | 4;

type CourseEditorStepperProps = {
  currentStep: CourseEditorStep;
  onStepChange: (step: CourseEditorStep) => void;
};

const steps = [
  {
    id: 1 as CourseEditorStep,
    title: "Overview",
    description: "Course information",
    icon: BookOpen,
  },
  {
    id: 2 as CourseEditorStep,
    title: "Pricing",
    description: "Price and duration",
    icon: IndianRupee,
  },
  {
    id: 3 as CourseEditorStep,
    title: "Curriculum",
    description: "Modules and lessons",
    icon: Layers3,
  },
  {
    id: 4 as CourseEditorStep,
    title: "Review",
    description: "Check and save",
    icon: ClipboardCheck,
  },
];

export default function CourseEditorStepper({
  currentStep,
  onStepChange,
}: CourseEditorStepperProps) {
  return (
    <nav
      aria-label="Course creation progress"
      className="w-full border-b border-line bg-surface px-3 py-5 sm:px-6"
    >
      <ol className="grid grid-cols-4 gap-1 sm:gap-3">
        {steps.map((step, index) => {
          const isActive = currentStep === step.id;
          const isCompleted = currentStep > step.id;
          const isAccessible = step.id <= currentStep;

          const Icon = step.icon;

          return (
            <li key={step.id} className="min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (isAccessible && !isActive) {
                    onStepChange(step.id);
                  }
                }}
                disabled={!isAccessible || isActive}
                aria-current={isActive ? "step" : undefined}
                aria-label={`${step.title}: ${
                  isCompleted
                    ? "completed"
                    : isActive
                      ? "current step"
                      : "locked"
                }`}
                className={`group flex w-full flex-col items-center text-center outline-none ${
                  isAccessible && !isActive
                    ? "cursor-pointer"
                    : "cursor-default"
                }`}
              >
                <span className="flex w-full items-center">
                  {index > 0 && (
                    <span
                      aria-hidden="true"
                      className={`h-0.5 flex-1 ${
                        isCompleted || isActive
                          ? "bg-[#800020]"
                          : "bg-line"
                      }`}
                    />
                  )}

                  <span
                    className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 sm:h-10 sm:w-10 ${
                      isActive
                        ? "border-[#800020] bg-[#800020] text-white"
                        : isCompleted
                          ? "border-[#800020] bg-[#800020] text-white"
                          : "border-line bg-surface text-ink-muted"
                    }`}
                  >
                    {isCompleted ? (
                      <Check size={17} strokeWidth={2.5} />
                    ) : !isAccessible ? (
                      <LockKeyhole size={15} />
                    ) : (
                      <Icon size={17} strokeWidth={2} />
                    )}
                  </span>

                  {index < steps.length - 1 && (
                    <span
                      aria-hidden="true"
                      className={`h-0.5 flex-1 ${
                        isCompleted ? "bg-[#800020]" : "bg-line"
                      }`}
                    />
                  )}
                </span>

                <span
                  className={`mt-2 text-[11px] font-semibold sm:text-sm ${
                    isActive
                      ? "text-[#800020]"
                      : isCompleted
                        ? "text-ink"
                        : "text-ink-muted"
                  }`}
                >
                  {step.title}
                </span>

                <span className="mt-0.5 hidden text-xs text-ink-muted sm:block">
                  {step.description}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
