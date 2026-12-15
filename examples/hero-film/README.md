# hero-film

The 21 second film at the top of the README: a kinetic hook ("Agents write code. Now, films."), a word swap, a
terminal that types the request, a free and local grid, a three beat stack and a call to action. Style pack: Retro Synthwave.
Genre: kinetic type. Voice, music and sound effects are generated locally; a different transition at every cut.

Make it again:

```bash
marketingagent voice && marketingagent retime
marketingagent music && marketingagent snap --tolerance 0.25
marketingagent sfx && marketingagent mix
marketingagent render --master --aspect 16:9
```

`snap` needs a tolerance of 0.25 s here, because the scene lengths come from the voice and the music's beats are about
0.47 s apart. Renders and generated audio are ignored by git.
