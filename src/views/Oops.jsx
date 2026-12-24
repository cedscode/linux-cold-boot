/** The net under every screen: a bug in one of them must not leave an empty page. It uses nothing that could be the broken part. Finished steps are saved by then. */
import { Component } from "react";

export class Net extends Component {
  state = { bug: null };
  static getDerivedStateFromError(bug) { return { bug }; }
  retry = () => this.setState({ bug: null });
  componentDidMount() { window.addEventListener("hashchange", this.retry); }
  componentWillUnmount() { window.removeEventListener("hashchange", this.retry); }
  render() {
    const { bug } = this.state; if (!bug) return this.props.children;
    return <main className="open"><div className="inner"><h1>That was the game.</h1><p className="say">Not you.</p><p>A screen broke. Every step you finished is saved.</p><p><code>{String(bug?.message ?? bug).split("\n")[0].slice(0, 160)}</code></p>
      <div className="go"><button type="button" className="btn main big" onClick={() => location.reload()}>Load it again</button><button type="button" className="btn plain" onClick={() => { if (location.hash === "#/") this.retry(); else location.hash = "#/"; }}>Back to the station</button></div></div></main>;
  }
}
