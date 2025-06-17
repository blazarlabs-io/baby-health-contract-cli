# Node >= 18 LTS and corepack enabled
```
brew install node           # or use NVM/ASDF
corepack enable             # gives you Yarn 4 out of the box

npm install -g @midnight-ntwrk/compact-cli   # Compact compiler & dev server
compact --version           # sanity-check the install
```
/contract folder

create the index.tx, witnesses.tx, main.compact, and empty managed/main folder
if the compile is success, 4 sub folders is created in managed/main folder

```
npm run compact
```

```
npm run build
```


/health-cli folder

have to install Yarn because of npm doesn't support the "workspace:"

```
npm run build
```