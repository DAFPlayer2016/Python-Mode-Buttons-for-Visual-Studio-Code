Python Mode Buttons
A beginner-friendly VS Code toolbar inspired by Mu Editor, bringing one-click Python Mode buttons directly to your editor title bar.

Features
Mode Selector (Mode): Switch effortlessly between Python 3, Pygame Zero, BBC micro:bit, and CircuitPython, or select your active Python interpreter.
Automatic Dependency Installer: When switching modes or running board/game tools, the extension checks your configured Python interpreter and automatically installs missing libraries (pgzero, uflash, microfs, pyserial) via pip.
Dynamic Run / Stop: Run and Play buttons automatically turn into a Stop button (Ctrl+C) while your program is running.
Live Python Plotter: Prints numeric tuples like print((10, 25)) in the terminal to render a real-time multi-line chart side by side.
Interactive REPL: Runs your current script with python -i so all variables and functions remain available in the interactive prompt.
Supported Modes
1. Python 3
Run / Stop: Save and execute your script in the integrated terminal.
Debug: Start debugging your script in the terminal.
REPL: Launch an interactive Python session preloaded with your current file.
Plotter: Open the real-time tuple plotter panel.
2. Pygame Zero
Play / Stop: Run your game using pgzero (pgzrun).
Images / Sounds / Music / Fonts: Automatically create and open the corresponding asset folders in your project directory.
3. BBC micro:bit
Flash: Compile and flash your Python script directly onto a connected micro:bit (uflash).
Files: List, upload, download, or delete files on the micro:bit (microfs).
REPL: Connect to the micro:bit serial REPL at 115200 baud.
Plotter: Plot sensor tuples streamed over serial.
4. CircuitPython
Serial: Connect to your CircuitPython board serial console at 115200 baud.
Plotter: Plot live numeric tuples from your board.
General Toolbar Actions
New / Load / Save: Create, open, and save Python files.
Zoom-in / Zoom-out: Adjust editor font size without scaling the entire VS Code UI.
Theme: Cycle between Light, Dark, and High Contrast themes.
Check: Inspect diagnostics and open the Problems panel if issues are found.
Help: Open the official documentation for the currently active mode.
Requirements
Visual Studio Code ^1.80.0
Microsoft Python Extension
Python 3 installed and selected in VS Code (python.defaultInterpreterPath)
