import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ListRow } from "@/components/ui/ListRow"
import { TabPill } from "@/components/ui/TabPill"
import { TextField } from "@/components/ui/TextField"
import "./styleguide.css"

const colors = [
  { name: "Blush", token: "--color-bg", use: "Page" },
  { name: "Surface", token: "--color-surface", use: "Cards" },
  { name: "Plum ink", token: "--color-text", use: "Text" },
  { name: "Rhododendron", token: "--color-primary", use: "Buttons" },
  { name: "Primary edge", token: "--color-primary-edge", use: "Button edge" },
  { name: "Marigold", token: "--color-highlight", use: "Active tab" },
  { name: "Mint", token: "--color-success", use: "Settled money" },
  { name: "Peach pink", token: "--color-memory", use: "Memories" },
  { name: "Border", token: "--color-border", use: "Dividers" },
  { name: "Strong border", token: "--color-border-strong", use: "Inputs" },
] as const

const Styleguide = () => {
  const [activeTab, setActiveTab] = useState("Days")

  return (
    <main className="design-guide">
      <div className="design-guide-shell">
        <header className="design-guide-header">
          <p>jhola / foundation</p>
          <h1>Jhola style guide</h1>
          <p>Tokens and components for building a kinder trip planner.</p>
        </header>

        <section aria-labelledby="color-title">
          <h2 className="design-guide-label" id="color-title">Color tokens</h2>
          <div className="design-guide-colors">
            {colors.map(({ name, token, use }) => (
              <article className="design-guide-swatch" key={token}>
                <div className="design-guide-swatch-chip" style={{ backgroundColor: `var(${token})` }} />
                <strong>{name}</strong>
                <code>{token}</code>
                <span>{use}</span>
              </article>
            ))}
          </div>
        </section>

        <div className="design-guide-grid">
          <Card variant="system" className="design-guide-panel">
            <h2>Baloo 2 for headings</h2>
            <p className="design-guide-body">Round and friendly, and it covers Devanagari: झोला</p>
            <p className="design-guide-type-sizes">H1 48, H2 30, H3 22</p>
            <p className="design-guide-body">Nunito for body, 16px. Bold for money and names.</p>
            <div className="design-guide-button-row">
              <Button variant="systemPrimary">Add expense</Button>
              <Button variant="systemSecondary">View trip</Button>
              <Button variant="systemDestructive">Remove</Button>
            </div>
            <div className="design-guide-button-row">
              <Button variant="systemPrimary" disabled>Disabled</Button>
              <Button variant="systemPrimary" loading>Saving</Button>
            </div>
          </Card>

          <Card variant="system" className="design-guide-panel">
            <h2>Keep it human</h2>
            <ListRow label="Corners" value="20px cards, pill buttons" />
            <ListRow label="Spacing" value="8, 16, 24, 32" />
            <ListRow label="Cute comes from" value="color and ticket shapes" />
            <ListRow label="Avoid" value="gradients, glass, emoji" />
            <ListRow label="Avoid" value="3 identical feature cards" />
            <ListRow label="Copy" value="plain verbs, real names" />
            <ListRow label="Motion" value="only after a tap" />
          </Card>

          <Card variant="system" className="design-guide-panel">
            <h2>TextField</h2>
            <TextField label="Trip name" placeholder="Pokhara with friends" />
            <TextField label="Email" type="email" placeholder="you@example.com" error="Enter a valid email address." />
          </Card>

          <Card variant="system" className="design-guide-panel">
            <h2>Tab / Pill</h2>
            <div className="design-guide-tabs" role="tablist" aria-label="Example trip views">
              {["Days", "Costs", "Photos"].map((tab) => (
                <TabPill
                  key={tab}
                  active={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </TabPill>
              ))}
            </div>
            <p className="design-guide-body">Selected view: <strong>{activeTab}</strong></p>
          </Card>

          <Card variant="system" className="design-guide-panel">
            <h2>ListRow</h2>
            <ListRow label="World Peace Pagoda" value="3 votes" />
            <ListRow label="Sam pays Bikash" value="NPR 6,000" />
          </Card>
        </div>
      </div>
    </main>
  )
}

export default Styleguide
