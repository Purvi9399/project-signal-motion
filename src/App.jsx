import { SignalStoryAnimation } from './SignalStoryAnimation';

export default function App() {
  return (
    <main className="lab">
      <header className="lab-head">
        <span className="lab-kicker">Signal Motion Lab · experiment</span>
        <h1>When data learns to speak</h1>
      </header>
      <SignalStoryAnimation />
      <p className="lab-note">
        Standalone prototype. Not integrated with the Project Signal product experience.
      </p>
    </main>
  );
}
