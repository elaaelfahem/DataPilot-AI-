# Run in an ordinary PowerShell terminal, from this directory, after installing Python.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
python --version
if ($LASTEXITCODE -ne 0) { throw 'Install Python from https://www.python.org/downloads/windows/ and reopen PowerShell.' }
python -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Unable to create the virtual environment.' }
$python = (Resolve-Path -LiteralPath '.\.venv\Scripts\python.exe').Path
& $python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed. Check internet access and package index.' }
& $python -m unittest discover -s tests -p 'test_*.py' -v
if ($LASTEXITCODE -ne 0) { throw 'LangGraph tests failed.' }
& $python app.py
