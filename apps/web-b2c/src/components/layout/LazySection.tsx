import { Component, Suspense, type ReactNode } from "react";

// A late module failure in a secondary section must not unmount its siblings.
export class LazySection extends Component<{
  children: ReactNode;
  pending?: ReactNode;
  unavailable?: ReactNode;
}> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.unavailable ?? null;
    return <Suspense fallback={this.props.pending ?? null}>{this.props.children}</Suspense>;
  }
}
