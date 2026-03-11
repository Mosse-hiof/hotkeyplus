import React from 'react';

export default function TitleBar() {
  return (
    <div className="titlebar">
      <div className="titlebar-title">
        <div className="logo" />
        Input Config
      </div>
      <div className="titlebar-controls">
        <button
          className="titlebar-btn"
          onClick={() => window.hotkeyAPI.minimizeWindow()}
          title="Minimize"
        >
          &#x2014;
        </button>
        <button
          className="titlebar-btn"
          onClick={() => window.hotkeyAPI.maximizeWindow()}
          title="Maximize"
        >
          &#x25A1;
        </button>
        <button
          className="titlebar-btn close"
          onClick={() => window.hotkeyAPI.closeWindow()}
          title="Close to tray"
        >
          &#x2715;
        </button>
      </div>
    </div>
  );
}
