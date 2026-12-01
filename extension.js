const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

let plotterPanel = null;
let currentMode = 'python3';
let isRunning = false;
let activeTerminal = null;

function setRunningState(state) {
  isRunning = state;
  vscode.commands.executeCommand('setContext', 'mu.isRunning', state);
}

function getOrCreateTerminal(name = 'Python Mode') {
  if (activeTerminal && activeTerminal.exitStatus === undefined) {
    return activeTerminal;
  }
  activeTerminal = vscode.window.createTerminal(name);
  return activeTerminal;
}

function getPythonPath() {
  const config = vscode.workspace.getConfiguration('python');
  return config.get('defaultInterpreterPath') || 'python';
}

function isModuleInstalled(pythonPath, moduleName) {
  return new Promise((resolve) => {
    execFile(pythonPath, ['-c', `import ${moduleName}`], (error) => {
      resolve(!error);
    });
  });
}

async function ensureModeDependencies(mode) {
  const modePackages = {
    pygamezero: [{ module: 'pgzero', pip: 'pgzero' }],
    microbit: [
      { module: 'uflash', pip: 'uflash' },
      { module: 'microfs', pip: 'microfs' },
      { module: 'serial', pip: 'pyserial' }
    ],
    circuitpython: [{ module: 'serial', pip: 'pyserial' }]
  };

  const requirements = modePackages[mode];
  if (!requirements) return true;

  const pythonPath = getPythonPath();
  const missing = [];

  for (const req of requirements) {
    const installed = await isModuleInstalled(pythonPath, req.module);
    if (!installed) {
      missing.push(req.pip);
    }
  }

  if (missing.length === 0) return true;

  return await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Installing required libraries (${missing.join(', ')})...`,
      cancellable: false
    },
    () => {
      return new Promise((resolve) => {
        execFile(pythonPath, ['-m', 'pip', 'install', ...missing], (error, stdout, stderr) => {
          if (error) {
            vscode.window.showErrorMessage(
              `Failed to install ${missing.join(', ')}: ${stderr || error.message}`
            );
            resolve(false);
          } else {
            vscode.window.showInformationMessage(
              `Installed ${missing.join(', ')} successfully!`
            );
            resolve(true);
          }
        });
      });
    }
  );
}

async function ensureSaved(editor) {
  if (!editor) return null;
  if (editor.document.isUntitled) {
    const uri = await vscode.window.showSaveDialog({
      filters: { 'Python Files': ['py'] }
    });
    if (!uri) return null;
    await vscode.workspace.fs.writeFile(uri, Buffer.from(editor.document.getText(), 'utf8'));
    const doc = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(doc);
    return uri.fsPath;
  }
  if (editor.document.isDirty) {
    await editor.document.save();
  }
  return editor.document.uri.fsPath;
}

function activate(context) {
  vscode.commands.executeCommand('setContext', 'mu.currentMode', currentMode);
  setRunningState(false);

  const simpleCommands = {
    'mu.load': 'workbench.action.files.openFile',
    'mu.save': 'workbench.action.files.save',
    'mu.zoomIn': 'editor.action.fontZoomIn',
    'mu.zoomOut': 'editor.action.fontZoomOut'
  };

  for (const [myCmd, vscodeCmd] of Object.entries(simpleCommands)) {
    context.subscriptions.push(
      vscode.commands.registerCommand(myCmd, () => {
        vscode.commands.executeCommand(vscodeCmd);
      })
    );
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.mode', async () => {
      const choice = await vscode.window.showQuickPick(
        [
          { label: '$(snake) Python 3', description: 'Standard mode for Python scripts', mode: 'python3' },
          { label: '$(game) Pygame Zero', description: '2D game creation (Play, Images, Sounds, Music, Fonts)', mode: 'pygamezero' },
          { label: '$(circuit-board) BBC micro:bit', description: 'MicroPython on micro:bit (Flash, Files, REPL, Plotter)', mode: 'microbit' },
          { label: '$(plug) CircuitPython', description: 'CircuitPython boards (Serial, Plotter)', mode: 'circuitpython' },
          { label: '$(settings-gear) Select Python Interpreter...', description: 'Choose Python version/environment', mode: 'interpreter' }
        ],
        { placeHolder: 'Select Python Mode' }
      );

      if (!choice) return;

      if (choice.mode === 'interpreter') {
        vscode.commands.executeCommand('python.setInterpreter');
      } else {
        currentMode = choice.mode;
        await vscode.commands.executeCommand('setContext', 'mu.currentMode', currentMode);
        const cleanLabel = choice.label.replace(/\$\([^)]+\)\s*/, '');
        vscode.window.showInformationMessage('Python Mode switched to: ' + cleanLabel);
        await ensureModeDependencies(currentMode);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.new', async () => {
      const doc = await vscode.workspace.openTextDocument({ language: 'python', content: '' });
      await vscode.window.showTextDocument(doc);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.run', async () => {
      const filePath = await ensureSaved(vscode.window.activeTextEditor);
      if (!filePath) return;

      const py = getPythonPath();
      const terminal = getOrCreateTerminal('Python Mode');
      terminal.show();
      setRunningState(true);
      terminal.sendText(`"${py}" "${filePath}"`);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.pgzPlay', async () => {
      const ready = await ensureModeDependencies('pygamezero');
      if (!ready) return;

      const filePath = await ensureSaved(vscode.window.activeTextEditor);
      if (!filePath) return;

      const py = getPythonPath();
      const terminal = getOrCreateTerminal('Python Mode');
      terminal.show();
      setRunningState(true);
      terminal.sendText(`"${py}" -m pgzero "${filePath}"`);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.stop', () => {
      if (activeTerminal && activeTerminal.exitStatus === undefined) {
        activeTerminal.show();
        activeTerminal.sendText('\u0003', false);
      }
      setRunningState(false);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.debug', async () => {
      const filePath = await ensureSaved(vscode.window.activeTextEditor);
      if (!filePath) return;
      vscode.commands.executeCommand('python.debugInTerminal');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.repl', async () => {
      const editor = vscode.window.activeTextEditor;
      const py = getPythonPath();
      const terminal = getOrCreateTerminal(currentMode === 'microbit' ? 'micro:bit REPL' : 'Python REPL');
      terminal.show();

      if (currentMode === 'microbit') {
        const ready = await ensureModeDependencies('microbit');
        if (!ready) return;

        const port = await vscode.window.showInputBox({
          prompt: 'Enter micro:bit COM port (e.g., COM3 on Windows or /dev/ttyACM0 on Linux/Mac)',
          placeHolder: 'COM3'
        });
        if (!port) return;
        terminal.sendText(`"${py}" -m serial.tools.miniterm ${port} 115200`);
        return;
      }

      if (editor && editor.document.getText().trim().length > 0) {
        const filePath = await ensureSaved(editor);
        if (filePath) {
          terminal.sendText(`"${py}" -i "${filePath}"`);
          return;
        }
      }
      terminal.sendText(`"${py}"`);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.mbFlash', async () => {
      const ready = await ensureModeDependencies('microbit');
      if (!ready) return;

      const filePath = await ensureSaved(vscode.window.activeTextEditor);
      if (!filePath) return;

      const py = getPythonPath();
      const terminal = getOrCreateTerminal('micro:bit Flash');
      terminal.show();
      terminal.sendText(`"${py}" -m uflash "${filePath}"`);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.mbFiles', async () => {
      const ready = await ensureModeDependencies('microbit');
      if (!ready) return;

      const action = await vscode.window.showQuickPick(
        [
          { label: '$(list-unordered) List files on micro:bit (ufs ls)', cmd: 'ls' },
          { label: '$(cloud-upload) Put current file onto micro:bit (ufs put)', cmd: 'put' },
          { label: '$(cloud-download) Get file from micro:bit (ufs get)', cmd: 'get' },
          { label: '$(trash) Remove file from micro:bit (ufs rm)', cmd: 'rm' }
        ],
        { placeHolder: 'micro:bit File Manager' }
      );
      if (!action) return;

      const py = getPythonPath();
      const terminal = getOrCreateTerminal('micro:bit Files');
      terminal.show();

      if (action.cmd === 'ls') {
        terminal.sendText(`"${py}" -m microfs ls`);
      } else if (action.cmd === 'put') {
        const filePath = await ensureSaved(vscode.window.activeTextEditor);
        if (!filePath) return;
        terminal.sendText(`"${py}" -m microfs put "${filePath}"`);
      } else {
        const fileName = await vscode.window.showInputBox({
          prompt: 'Enter filename on micro:bit (e.g., main.py)',
          placeHolder: 'main.py'
        });
        if (!fileName) return;
        terminal.sendText(`"${py}" -m microfs ${action.cmd} "${fileName}"`);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.cpSerial', async () => {
      const ready = await ensureModeDependencies('circuitpython');
      if (!ready) return;

      const port = await vscode.window.showInputBox({
        prompt: 'Enter CircuitPython COM port (e.g., COM4 on Windows or /dev/ttyACM0 on Linux/Mac)',
        placeHolder: 'COM4'
      });
      if (!port) return;

      const py = getPythonPath();
      const terminal = getOrCreateTerminal('CircuitPython Serial');
      terminal.show();
      terminal.sendText(`"${py}" -m serial.tools.miniterm ${port} 115200`);
    })
  );

  async function openAssetFolder(folderName) {
    const editor = vscode.window.activeTextEditor;
    let basePath;

    if (editor && !editor.document.isUntitled) {
      basePath = path.dirname(editor.document.uri.fsPath);
    } else if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
      basePath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    } else {
      const filePath = await ensureSaved(editor);
      if (!filePath) return;
      basePath = path.dirname(filePath);
    }

    const target = path.join(basePath, folderName);
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
    await vscode.env.openExternal(vscode.Uri.file(target));
  }

  context.subscriptions.push(vscode.commands.registerCommand('mu.pgzImages', () => openAssetFolder('images')));
  context.subscriptions.push(vscode.commands.registerCommand('mu.pgzFonts', () => openAssetFolder('fonts')));
  context.subscriptions.push(vscode.commands.registerCommand('mu.pgzSounds', () => openAssetFolder('sounds')));
  context.subscriptions.push(vscode.commands.registerCommand('mu.pgzMusic', () => openAssetFolder('music')));

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.theme', async () => {
      const config = vscode.workspace.getConfiguration('workbench');
      const current = config.get('colorTheme');
      const themes = ['Default Light Modern', 'Default Dark Modern', 'Default High Contrast'];
      const nextIndex = (themes.indexOf(current) + 1) % themes.length;
      await config.update('colorTheme', themes[nextIndex], vscode.ConfigurationTarget.Global);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.check', () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;

      const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
      if (diagnostics.length === 0) {
        vscode.window.showInformationMessage('Check complete: No errors or warnings found!');
      } else {
        vscode.commands.executeCommand('workbench.actions.view.problems');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.help', () => {
      const docs = {
        python3: 'https://codewith.mu/en/tutorials/',
        pygamezero: 'https://pygame-zero.readthedocs.io/en/stable/',
        microbit: 'https://microbit-micropython.readthedocs.io/en/latest/',
        circuitpython: 'https://docs.circuitpython.org/en/latest/docs/'
      };
      const url = docs[currentMode] || docs.python3;
      vscode.env.openExternal(vscode.Uri.parse(url));
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mu.plotter', () => {
      if (plotterPanel) {
        plotterPanel.reveal(vscode.ViewColumn.Beside);
        return;
      }

      plotterPanel = vscode.window.createWebviewPanel(
        'pythonPlotter',
        'Python Plotter',
        vscode.ViewColumn.Beside,
        { enableScripts: true }
      );

      plotterPanel.webview.html = getPlotterHtml();
      plotterPanel.onDidDispose(() => {
        plotterPanel = null;
      });
    })
  );

  if (vscode.window.onDidEndTerminalShellExecution) {
    context.subscriptions.push(
      vscode.window.onDidEndTerminalShellExecution(() => {
        setRunningState(false);
      })
    );
  }

  if (vscode.window.onDidStartTerminalShellExecution) {
    context.subscriptions.push(
      vscode.window.onDidStartTerminalShellExecution(async (event) => {
        const stream = event.execution.read();
        for await (const data of stream) {
          if (!plotterPanel) continue;
          const clean = data.replace(/\x1b\[[0-9;]*m/g, '');
          const matches = clean.match(/\(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+\s*\)/g);
          if (matches) {
            for (const item of matches) {
              const numbers = item
                .replace(/[()]/g, '')
                .split(',')
                .map((n) => parseFloat(n.trim()))
                .filter((n) => !isNaN(n));
              if (numbers.length > 0) {
                plotterPanel.webview.postMessage({ values: numbers });
              }
            }
          }
        }
      })
    );
  }

  context.subscriptions.push(
    vscode.window.onDidCloseTerminal((closed) => {
      if (closed === activeTerminal) {
        activeTerminal = null;
        setRunningState(false);
      }
    })
  );
}

function getPlotterHtml() {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <style>',
    '    body { font-family: sans-serif; margin: 0; padding: 12px; background: var(--vscode-editor-background); color: var(--vscode-editor-foreground); }',
    '    .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }',
    '    h3 { margin: 0; font-size: 14px; }',
    '    button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 4px 10px; border-radius: 3px; cursor: pointer; font-size: 12px; }',
    '    button:hover { background: var(--vscode-button-hoverBackground); }',
    '    p { margin: 0 0 12px 0; font-size: 12px; opacity: 0.8; }',
    '    canvas { width: 100%; height: 260px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }',
    '  </style>',
    '</head>',
    '<body>',
    '  <div class="header">',
    '    <h3>Python Plotter</h3>',
    '    <button id="clearBtn">Clear</button>',
    '  </div>',
    '  <p>Print numeric tuples in Python (e.g. <code>print((10, 25))</code>) to plot in real time.</p>',
    '  <canvas id="chart" width="600" height="260"></canvas>',
    '  <script>',
    '    const canvas = document.getElementById("chart");',
    '    const ctx = canvas.getContext("2d");',
    '    const history = [];',
    '    const maxPoints = 60;',
    '    const colors = ["#4ec9b0", "#ce9178", "#569cd6", "#dcdcaa", "#c586c0"];',
    '    document.getElementById("clearBtn").addEventListener("click", () => {',
    '      history.length = 0;',
    '      ctx.clearRect(0, 0, canvas.width, canvas.height);',
    '    });',
    '    function draw() {',
    '      ctx.clearRect(0, 0, canvas.width, canvas.height);',
    '      if (history.length < 2) return;',
    '      let min = Infinity, max = -Infinity;',
    '      history.forEach(pt => pt.forEach(v => {',
    '        if (v < min) min = v;',
    '        if (v > max) max = v;',
    '      }));',
    '      if (min === max) { min -= 1; max += 1; }',
    '      const seriesCount = Math.max(...history.map(pt => pt.length));',
    '      for (let s = 0; s < seriesCount; s++) {',
    '        ctx.beginPath();',
    '        ctx.strokeStyle = colors[s % colors.length];',
    '        ctx.lineWidth = 2;',
    '        let started = false;',
    '        history.forEach((pt, i) => {',
    '          if (pt[s] === undefined) return;',
    '          const x = (i / (maxPoints - 1)) * canvas.width;',
    '          const y = canvas.height - ((pt[s] - min) / (max - min)) * (canvas.height - 20) - 10;',
    '          if (!started) { ctx.moveTo(x, y); started = true; }',
    '          else ctx.lineTo(x, y);',
    '        });',
    '        ctx.stroke();',
    '      }',
    '    }',
    '    window.addEventListener("message", event => {',
    '      const vals = event.data.values;',
    '      if (vals && vals.length) {',
    '        history.push(vals);',
    '        if (history.length > maxPoints) history.shift();',
    '        draw();',
    '      }',
    '    });',
    '  </script>',
    '</body>',
    '</html>'
  ].join('\n');
}

function deactivate() {}

module.exports = { activate, deactivate };
