const MPEG1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const MPEG2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]

/**
 * Audio bytes of an MP3 (ID3 tags stripped) and the first frame's bitrate in kbps.
 * shortcut: assumes constant bitrate (VBR files loop at the first frame's rate, so the
 * live clock drifts); upgrade by reading the Xing/VBRI header or counting frames.
 */
export function mp3Info(buf: Buffer): { audio: Buffer; kbps: number } | null {
    let start = 0
    if (buf.toString('latin1', 0, 3) === 'ID3') start = 10 + ((buf[6] & 127) << 21 | (buf[7] & 127) << 14 | (buf[8] & 127) << 7 | (buf[9] & 127))
    let end = buf.length
    if (end - 128 > start && buf.toString('latin1', end - 128, end - 125) === 'TAG') end -= 128
    for (let i = start; i < end - 4; i++) {
        if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) continue
        const version = (buf[i + 1] >> 3) & 3 // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
        const layer = (buf[i + 1] >> 1) & 3 // 1 = Layer III
        const idx = buf[i + 2] >> 4
        if (layer !== 1 || version === 1 || idx === 0 || idx === 15) continue
        return { audio: buf.subarray(i, end), kbps: (version === 3 ? MPEG1_L3 : MPEG2_L3)[idx] }
    }
    return null
}
