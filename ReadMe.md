# Node >= 18 LTS and corepack enabled
```shell
brew install node           # or use NVM/ASDF
corepack enable             # gives you Yarn 4 out of the box

npm install -g @midnight-ntwrk/compact-cli   # Compact compiler & dev server
compact --version           # sanity-check the install
```
/contract folder

create the index.tx, witnesses.tx, main.compact, and empty managed/main folder
if the compile is success, 4 sub folders is created in managed/main folder

```shell
npm run compact
```

```shell
npm run build
```


/baby-cli folder

have to install Yarn because of npm doesn't support the "workspace:"

```shell
yarn build
```

```shell
yarn test
```

to create the env file

```shell
touch .env
```



