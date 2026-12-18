import type { Meta, StoryObj } from "@storybook/react-vite"

const swatches = [
  ["Canvas", "bg-obsidian"],
  ["Panel", "bg-panel"],
  ["Elevated", "bg-elevated"],
  ["Overlay", "bg-overlay"],
  ["Selected", "bg-selected"],
  ["Primary action", "bg-mint"],
  ["Focus", "bg-mint-bright"],
  ["Muted text", "bg-secondary-text"],
  ["Error text", "bg-danger-text"],
] as const

const meta = {
  title: "Foundations/Obsidian Kinetic",
  parameters: { layout: "padded" },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const Color: Story = {
  render: () => (
    <ul className="grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-3">
      {swatches.map(([label, background]) => (
        <li key={label} className="border-edge-panel rounded-xl border p-3">
          <div aria-hidden="true" className={`h-12 rounded-md ${background}`} />
          <p className="mt-2 text-sm font-semibold">{label}</p>
        </li>
      ))}
    </ul>
  ),
}

export const Typography: Story = {
  render: () => (
    <div className="grid max-w-md gap-3">
      <h1 className="text-3xl leading-tight font-extrabold tracking-tight">
        Strength Foundation
      </h1>
      <h2 className="text-[22px] leading-7 font-extrabold tracking-tight">
        Upper Body Strength
      </h2>
      <p className="section-label">Target load</p>
      <p className="text-4xl font-extrabold tabular-nums">
        80 <span className="section-label">kg</span>
      </p>
      <p className="text-secondary-text text-sm/5">
        Complete the working set before starting the rest timer.
      </p>
    </div>
  ),
}
