import React from "react";
import { Scissors } from "lucide-react";
import { HairStudioWorkbench } from "./hair-studio";
import "./app.css";

export function App() {
  return (
    <div className="tc-shell">
      <header className="tc-header">
        <div className="tc-brand">
          <span className="tc-logo" aria-hidden="true">
            <Scissors size={18} />
          </span>
          <div>
            <h1>TonyCard</h1>
            <p>Tony 沟通卡 · 去理发店前的本地试色、多档发型对比与设计卡工具</p>
          </div>
        </div>
        <div className="tc-header-meta">
          <a
            className="tc-pill tc-pill-link"
            href="https://github.com/AryluMe/TonyCard"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
          <span className="tc-pill">MITNA-1.0</span>
          <span className="tc-pill">纯本地零上传</span>
        </div>
      </header>

      <main className="tc-main">
        <HairStudioWorkbench />
      </main>

      <footer className="tc-footer">
        <span>TonyCard · 内置示例为 AI 生成虚拟人物，零真人肖像风险 · 作者不提供或代付任何生图 API</span>
        <span>License: MITNA-1.0 (MIT + No Anthropic · Source-Available)</span>
      </footer>
    </div>
  );
}

export default App;
