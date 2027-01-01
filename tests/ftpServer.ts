import { once } from 'node:events'
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net'

/** How a file is sent: whole, cut halfway with an error at the end, or without ever ending. */
type Sending = 'whole' | 'cut' | 'stalled'

interface FtpFile {
    content: Buffer
    sending?: Sending
}

/** The smallest FTP server that lets anybody download some files, by their path. */
class FtpServer {
    /** The commands that it received. */
    readonly commands: string[] = []
    /** The connections that are open now. */
    readonly sockets = new Set<Socket>()
    private readonly files: Record<string, FtpFile>
    private readonly server: Server

    constructor(files: Record<string, FtpFile>) {
        this.files = files
        this.server = createServer((socket) => this.serve(this.track(socket)))
    }

    /** Starts it and returns its URL. */
    async start(): Promise<string> {
        await once(this.server.listen(0, '127.0.0.1'), 'listening')
        return `ftp://127.0.0.1:${(this.server.address() as AddressInfo).port}`
    }

    stop(): void {
        this.sockets.forEach((socket) => socket.destroy())
        this.server.close()
    }

    private track(socket: Socket): Socket {
        this.sockets.add(socket)
        return socket.on('close', () => this.sockets.delete(socket)).on('error', () => {})
    }

    private serve(control: Socket): void {
        let data: Promise<Socket> | undefined
        const answer = (text: string) => control.write(`${text}\r\n`)

        const execute = async (line: string) => {
            this.commands.push(line)
            const [command] = line.split(' ', 1)
            const argument = line.slice(command.length + 1)
            if (command === 'USER') {
                answer(argument === 'anonymous' ? '230 Welcome' : '530 Only anonymous')
            } else if (command === 'EPSV') {
                const passive = createServer().listen(0, '127.0.0.1')
                data = once(passive, 'connection').then(([socket]) => {
                    passive.close()
                    return this.track(socket)
                })
                await once(passive, 'listening')
                answer(`229 Entering Extended Passive Mode (|||${(passive.address() as AddressInfo).port}|)`)
            } else if (command === 'RETR') {
                const file = this.files[argument]
                const socket = await data!
                if (!file) {
                    socket.destroy()
                    answer('550 No such file')
                    return
                }
                answer('150 Here it comes')
                const { content, sending } = file
                if (sending === 'stalled') {
                    socket.write(content)
                } else if (sending === 'cut') {
                    socket.end(content.subarray(0, content.length / 2), () => answer('426 Connection closed'))
                } else {
                    socket.end(content, () => answer('226 Done'))
                }
            } else {
                answer(command === 'TYPE' ? '200 OK' : '502 Not implemented')
            }
        }

        answer('220 Ready')
        control.setEncoding('utf-8').on('data', (text) => {
            String(text).split('\r\n').filter(Boolean).forEach((line) => void execute(line))
        })
    }
}

export { FtpServer }
