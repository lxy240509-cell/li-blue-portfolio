# Floating Island / 浮空岛

A low-poly Three.js scene built from procedural geometry. The public version includes the scene, its HTML shell, and the build script. It does not require external models or textures.

这个浮空岛不依赖外部模型或贴图。地形、材质、灯光和动画都在源码里，可以拖拽旋转、缩放和平移，观察不同角度下的构图。

## Build / 构建

进入 [source](source/) 后运行：

```sh
npm ci
npm run build
```

打开生成的 `dist/model.html` 即可离线浏览。公开版不包含本地开发服务器或截图脚本。
