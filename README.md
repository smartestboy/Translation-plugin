# Translation Plugin for IT Documentation Readers

本插件为中国IT技术文档阅读者设计，支持：
- 选中网页单词后弹出悬浮小窗口
- 小窗口包含翻译、加入生词本、纠正翻译并记录到生词本功能
- 支持后续集成翻译API和本地生词本存储

## 目录结构
- manifest.json
- src/ 主要脚本
- assets/ 静态资源
- .github/ 项目管理

## 快速开始
1. 在 Chrome 浏览器扩展管理页面加载本项目文件夹
2. 安装python3，配置环境变量python和\Python38\Scripts，在cmd窗口执行`pip install ..\Translation_lugin\server\requirements.txt`安装依赖
3. 执行启动脚本..\Translation_lugin\run_append_wordbook.bat
4. 选中网页单词体验弹窗和翻译功能

## 后续开发
- 集成翻译API（如有道、百度、Google等）
- 生词本本地/云端同步
- UI美化
