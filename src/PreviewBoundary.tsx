import { Component, type ReactNode } from "react";

export class PreviewBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback ?? (
      <div className="empty">
        3D preview is unavailable in this browser. Review the dimensions below;
        your workspace has not changed.
      </div>
    ) : (
      this.props.children
    );
  }
}
