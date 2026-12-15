import { Component, type ReactNode } from "react";
import { ErrorState } from "./product/ErrorState.tsx";

/** Route-level crash catcher: shows a plain-words 500 with a retry that resets the tree. */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error(JSON.stringify({ level: "error", msg: "route crashed", error: error.message }));
  }

  private reset = () => this.setState({ error: null });

  override render() {
    if (this.state.error) {
      return (
        <ErrorState
          title="Something went wrong"
          detail="This screen crashed. Try again — if it keeps happening, that's on us, not you."
          onRetry={this.reset}
        />
      );
    }
    return this.props.children;
  }
}
