说明：

这是一个本地测试用的轻量 Flask 服务，用来接收扩展上传的 Excel（xlsx）并追加到项目下的 `server/data/wordbook.xlsx`。

依赖：
- Python 3.8+
- 安装依赖：

pip install -r requirements.txt

运行：

python append_wordbook.py

行为说明：
- POST /append_wordbook: 接收字段 `file`（form-data），为 xlsx 文件。
  - 若 `server/data/wordbook.xlsx` 不存在：直接将上传文件保存为该路径。
  - 若存在：在文件锁保护下读取现有文件并把上传文件的内容追加到现有 active sheet（如果 header 相同会跳过第一行），保存并原子替换。
  - 返回 JSON: { success: true, path: '<abs path>', appended: true, count: <int> }

注意：
- 服务器不会对单词做去重（按你的要求）。
- 在 Windows 下运行 Flask 时若提示端口被占用请检查是否已有服务在 5678 端口运行。
